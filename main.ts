import { Command } from "@cliffy/command";
import { Secret, Input } from "@cliffy/prompt";
import { colors } from "@cliffy/ansi/colors";
import { hasConfig, saveConfig, initializeSoul, loadConfig, initializePlaybooks } from "./config/user_prefs.ts";
import { CodieSpinner } from "./utils/ui.ts";
import { renderMarkdown } from "./utils/highlighter.ts";
import { ChatMessage } from "./core/llm_client.ts";
import { initDB, addMessage, getHistory, clearSession } from "./core/memory.ts";
import { route } from "./core/router.ts";
import { initMcpClient, closeMcpClient } from "./core/mcp_client.ts";
import { load } from "@std/dotenv";

try {
  await load({ export: true });
} catch (_e) {
  // Ignorar si no hay archivo .env
}

if (import.meta.main) {
  const args = Deno.args;
  const isSetupOrHelp = args.includes("setup") || args.includes("help") || args.includes("-h") || args.includes("--help");
  
  if (!isSetupOrHelp) {
    const configExists = await hasConfig();
    if (!configExists) {
      console.error(colors.red("Error: Serverus no está configurado."));
      console.log(colors.yellow("Por favor, ejecuta 'serverus setup' primero para configurar tu API Key."));
      Deno.exit(1);
    }
  }

  try {
    await new Command()
      .name("codie")
      .version("2.2.0")
      .description("Tu agente de IA local para ingeniería de software y pentesting.")
      .option("-a, --ai <profile:string>", "Sobrescribe el perfil de IA a utilizar para esta ejecución (ej. openai, openrouter, ollama)")
      .option("-w, --watchdog", "Inicia Serverus en modo de auditoría continua (Watchdog)")
      .action(async (options) => {
         if (options.ai) {
             const { setActiveProfile } = await import("./config/ai_profiles.ts");
             await setActiveProfile(options.ai);
         }
         
         const config = await loadConfig();
         if (config.apiKey) {
             Deno.env.set("OPENAI_API_KEY", config.apiKey);
         }
         if (config.openrouterKey) {
             Deno.env.set("OPENROUTER_API_KEY", config.openrouterKey);
         }
         if (config.geminiKey) {
             Deno.env.set("GEMINI_API_KEY", config.geminiKey);
         }
         if (config.claudeKey) {
             Deno.env.set("ANTHROPIC_API_KEY", config.claudeKey);
         }

         await initializeSoul();
         await initializePlaybooks();
         initDB();
         
         CodieSpinner.start("Conectando con servidores MCP...");
         await initMcpClient();
         CodieSpinner.stop();

         const sessionId = "default";
         
         console.log(colors.bold.green("Serverus inicializado.") + colors.gray(" Comandos: 'exit' | 'clear' | '/edit' (abre editor para código largo)\n"));

         while (true) {
           let text = "";
           
           if (options.watchdog) {
             const target = config.watchdogTarget || "127.0.0.1";
             text = `Ejecuta tu rutina de monitoreo sobre el objetivo ${target}. Compara con tu Target State Database y reporta si hay anomalías.`;
             console.log(colors.bold.yellow(`\n[WATCHDOG MODE] Ejecutando escaneo sobre ${target}...`));
           } else {
             const userInput = await Input.prompt({
               message: colors.bold.cyan("Tú:"),
             });

             const trimmedInput = userInput.trim();
             if (!trimmedInput) continue;
             
             if (trimmedInput.toLowerCase() === "/edit" || trimmedInput.toLowerCase() === "/code") {
               CodieSpinner.start("Abriendo editor externo...");
             const tempPath = await Deno.makeTempFile({ suffix: ".md" });
             await Deno.writeTextFile(tempPath, "<!-- Pega tu código masivo aquí. Guarda y cierra la pestaña/editor para enviar a Codie -->\n\n");
             
             let editorLaunched = false;
             const editors = ["code", Deno.env.get("EDITOR"), "nano", "vim"].filter(Boolean) as string[];
             
             CodieSpinner.stop();
             console.log(colors.gray("Esperando a que cierres el editor..."));
             
             for (const editor of editors) {
               try {
                 const args = editor === "code" ? ["--wait", tempPath] : [tempPath];
                 const cmd = new Deno.Command(editor, { args, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
                 const output = await cmd.output();
                 if (output.success) {
                   editorLaunched = true;
                   break;
                 }
               } catch (_e) {
                 // Continuar intentando con el siguiente editor
               }
             }
             
             if (!editorLaunched) {
               console.error(colors.red("\nError: No se pudo lanzar ningún editor (code, $EDITOR, nano, vim).\n"));
               await Deno.remove(tempPath).catch(() => {});
               continue;
             }
             
             const rawEditorContent = await Deno.readTextFile(tempPath);
             await Deno.remove(tempPath).catch(() => {});
             
             text = rawEditorContent.split("\n")
               .filter(line => !line.startsWith("<!-- Pega tu código masivo aquí"))
               .join("\n").trim();
             
             if (!text) {
               console.log(colors.yellow("Envío cancelado (el archivo estaba vacío)."));
               continue;
             }
             
             console.log(`\n${colors.bold.cyan("Tú (vía Editor):")}\n${renderMarkdown(text)}\n`);
           } else {
             text = trimmedInput;
             
             // --- ECHO DE SEGURIDAD (FASE 6 / SHORT INPUT) ---
             const linesCount = text.split("\n").length;
             if (linesCount < 10) {
               // Subimos 1 línea para borrar el prompt original de Cliffy y N líneas por el contenido
               // (En Cliffy, el texto presionado con Enter baja 1 línea el cursor)
               for (let i = 0; i <= linesCount; i++) {
                 Deno.stdout.writeSync(new TextEncoder().encode('\x1B[1A\x1B[2K'));
               }
               // Reimprimir el texto formateado
               console.log(`\n${colors.bold.cyan("Tú:")}\n${renderMarkdown(text)}\n`);
             }
             }
             // Si es >= 10 líneas, lo dejamos crudo en la terminal por seguridad.
           }

           
           if (text.toLowerCase() === "exit" || text.toLowerCase() === "quit") {
             console.log(colors.gray("Hasta luego."));
             await closeMcpClient();
             break;
            }
           
           if (text.toLowerCase() === "clear") {
             clearSession(sessionId);
             console.log(colors.yellow("Historial de la sesión borrado."));
             continue;
           }

           const userMsg: ChatMessage = { role: "user", content: text };
           addMessage(sessionId, userMsg);
           
           CodieSpinner.start("Pensando...");
           
           try {
             const history = getHistory(sessionId);
             const response = await route(text, sessionId, history);
             
             CodieSpinner.stop();
             console.log(`\n${colors.bold.green("Serverus:")}\n${renderMarkdown(response)}\n`);
           } catch (err) {
             CodieSpinner.stop();
             console.error(colors.red(`\nError: ${err instanceof Error ? err.message : String(err)}\n`));
           }
           
           if (options.watchdog) {
             const interval = (config.watchdogIntervalMinutes || 60) * 60 * 1000;
             console.log(colors.gray(`\n[WATCHDOG MODE] Durmiendo por ${config.watchdogIntervalMinutes || 60} minutos...`));
             await new Promise(r => setTimeout(r, interval));
           }
         }
      })
      .command("setup", "Configura las preferencias iniciales y tus API Keys.")
      .action(async () => {
        console.log(colors.bold.blue("=== Configuración de Serverus ==="));
        
        let existingConfig: any = null;
        if (await hasConfig()) {
          try {
            existingConfig = await loadConfig();
          } catch (e) {
            // Ignorar error de carga para continuar con el setup limpio si está corrupto
          }
        }

        const openaiMsg = existingConfig?.apiKey 
          ? `Ingresa tu API Key de OpenAI (Enter para mantener la actual: ${existingConfig.apiKey.slice(0, 7)}***):`
          : "Ingresa tu API Key de OpenAI (Presiona Enter para omitir):";

        const apiKeyInput = await Secret.prompt({ message: openaiMsg });
        const finalApiKey = apiKeyInput || existingConfig?.apiKey;

        const openrouterMsg = existingConfig?.openrouterKey 
          ? `Ingresa tu API Key de OpenRouter (Enter para mantener la actual: ${existingConfig.openrouterKey.slice(0, 7)}***):`
          : "Ingresa tu API Key de OpenRouter (Presiona Enter para omitir):";

        const openrouterInput = await Secret.prompt({ message: openrouterMsg });
        const finalOpenrouterKey = openrouterInput || existingConfig?.openrouterKey;

        const geminiMsg = existingConfig?.geminiKey 
          ? `Ingresa tu API Key de Gemini (Enter para mantener la actual: ${existingConfig.geminiKey.slice(0, 7)}***):`
          : "Ingresa tu API Key de Gemini (Presiona Enter para omitir):";

        const geminiInput = await Secret.prompt({ message: geminiMsg });
        const finalGeminiKey = geminiInput || existingConfig?.geminiKey;

        const claudeMsg = existingConfig?.claudeKey 
          ? `Ingresa tu API Key nativa de Claude (Enter para mantener la actual: ${existingConfig.claudeKey.slice(0, 7)}***):`
          : "Ingresa tu API Key nativa de Claude (Presiona Enter para omitir):";

        const claudeInput = await Secret.prompt({ message: claudeMsg });
        const finalClaudeKey = claudeInput || existingConfig?.claudeKey;

        const notionMsg = existingConfig?.notionApiKey
          ? `Ingresa tu API Key de Notion (Enter para mantener la actual: ${existingConfig.notionApiKey.slice(0, 7)}***):`
          : "Ingresa tu API Key de Notion (Opcional, Enter para saltar):";

        const notionApiKeyInput = await Input.prompt({
          message: notionMsg,
        });
        const finalNotionApiKey = notionApiKeyInput || existingConfig?.notionApiKey;

        const gmailIdMsg = existingConfig?.gmailClientId
          ? `Ingresa tu Google Client ID (Enter para mantener el actual: ${existingConfig.gmailClientId.slice(0, 7)}***):`
          : "Ingresa tu Google Client ID de OAuth (Opcional, Enter para saltar):";

        const gmailClientIdInput = await Input.prompt({
          message: gmailIdMsg,
        });
        const finalGmailClientId = gmailClientIdInput || existingConfig?.gmailClientId;

        const gmailSecretMsg = existingConfig?.gmailClientSecret
          ? `Ingresa tu Google Client Secret (Enter para mantener el actual: ${existingConfig.gmailClientSecret.slice(0, 7)}***):`
          : "Ingresa tu Google Client Secret de OAuth (Opcional, Enter para saltar):";

        const gmailClientSecretInput = await Input.prompt({
          message: gmailSecretMsg,
        });
        const finalGmailClientSecret = gmailClientSecretInput || existingConfig?.gmailClientSecret;

        const webhookMsg = existingConfig?.webhookUrl
          ? `Ingresa tu Webhook URL (Slack/Discord) (Enter para mantener el actual: ${existingConfig.webhookUrl.slice(0, 15)}...):`
          : "Ingresa tu Webhook URL para alertas (Opcional, Enter para saltar):";
        const webhookInput = await Input.prompt({ message: webhookMsg });
        const finalWebhookUrl = webhookInput || existingConfig?.webhookUrl;

        const targetMsg = existingConfig?.watchdogTarget
          ? `Ingresa el objetivo para el Watchdog (Enter para mantener: ${existingConfig.watchdogTarget}):`
          : "Ingresa el objetivo por defecto para el Watchdog (IP o URL) (Opcional):";
        const targetInput = await Input.prompt({ message: targetMsg });
        const finalWatchdogTarget = targetInput || existingConfig?.watchdogTarget;

        const intervalMsg = existingConfig?.watchdogIntervalMinutes
          ? `Ingresa el intervalo del Watchdog en minutos (Enter para mantener: ${existingConfig.watchdogIntervalMinutes}):`
          : "Ingresa el intervalo del Watchdog en minutos (Por defecto: 60):";
        const intervalInput = await Input.prompt({ message: intervalMsg });
        const finalInterval = intervalInput ? parseInt(intervalInput, 10) : (existingConfig?.watchdogIntervalMinutes || 60);

        try {
          await saveConfig({ 
            apiKey: finalApiKey || undefined, 
            openrouterKey: finalOpenrouterKey || undefined,
            geminiKey: finalGeminiKey || undefined,
            claudeKey: finalClaudeKey || undefined,
            notionApiKey: finalNotionApiKey || undefined, 
            gmailClientId: finalGmailClientId || undefined,
            gmailClientSecret: finalGmailClientSecret || undefined,
            webhookUrl: finalWebhookUrl || undefined,
            watchdogTarget: finalWatchdogTarget || undefined,
            watchdogIntervalMinutes: finalInterval
          });
          console.log(colors.green("\n¡Configuración guardada exitosamente en ~/.serverus/config.json!"));
          
          // Crear profiles.json por defecto si no existe
          const { getProfiles } = await import("./config/ai_profiles.ts");
          await getProfiles();
          
        } catch (error) {
          console.error(colors.red("\nHubo un problema al guardar la configuración."));
          Deno.exit(1);
        }
      })
      .command("learn <file> <tech_name>", "Lee un archivo local y lo memoriza en la base de datos KV de Serverus.")
      .action(async (_options, file: string, tech_name: string) => {
        try {
          const content = await Deno.readTextFile(file);
          const { saveDoc } = await import("./core/knowledge_base.ts");
          CodieSpinner.start(`Memorizando ${tech_name}...`);
          await saveDoc(tech_name, content);
          CodieSpinner.stop();
          console.log(colors.green(`\n¡Éxito! El archivo '${file}' se ha memorizado bajo la tecnología '${tech_name}'.`));
        } catch (error) {
          CodieSpinner.stop();
          console.error(colors.red(`\nError al aprender el archivo: ${error instanceof Error ? error.message : String(error)}`));
          Deno.exit(1);
        }
      })
      .parse(Deno.args);
  } catch (error) {
    if (error instanceof Error && error.message.includes("Interrupted")) {
        console.log(colors.gray("\nSesión finalizada por el usuario."));
        Deno.exit(0);
    }
    console.error(colors.red(`Error fatal: ${error instanceof Error ? error.message : String(error)}`));
    Deno.exit(1);
  }
}
