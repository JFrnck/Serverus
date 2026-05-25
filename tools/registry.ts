import { leer_archivo, escribir_archivo } from "./system/fs.ts";
import { createNotionPage } from "./integrations/notion.ts";
import { readRecentEmails } from "./integrations/gmail.ts";
import { read_documentation, get_tech_docs, web_search_and_learn } from "./system/web_reader.ts";
import { run_background_command, kill_background_process } from "./system/background_jobs.ts";
import { delegate_task } from "./agents/delegator.ts";
import { callMcpTool, getMcpTools } from "../core/mcp_client.ts";
import { save_asset, get_target_state } from "../core/target_state.ts";
import { send_critical_alert } from "../utils/notifier.ts";
import { generate_executive_report } from "../utils/reporter.ts";

export const coderTools = [
  {
    type: "function",
    safe: false,
    function: {
      name: "delegate_task",
      description: "Delega una tarea analítica o generativa a otro modelo de lenguaje (Sub-Agente) más barato o rápido.",
      parameters: {
        type: "object",
        properties: {
          task_description: { type: "string", description: "Instrucciones detalladas de la tarea" },
          input_context: { type: "string", description: "El texto, código o log a analizar" },
          ai_profile: { type: "string", description: "El ID del perfil de IA a usar (ej. 'gemini', 'openrouter', 'ollama')" }
        },
        required: ["task_description", "input_context", "ai_profile"]
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "leer_archivo",
      description: "Lee silenciosamente el contenido de un archivo local. Utilízalo para entender el código fuente antes de modificarlo.",
      parameters: {
        type: "object",
        properties: {
          ruta: {
            type: "string",
            description: "Ruta relativa o absoluta al archivo a leer."
          }
        },
        required: ["ruta"]
      }
    }
  },
  {
    type: "function",
    safe: false,
    function: {
      name: "escribir_archivo",
      description: "Crea o sobreescribe un archivo en el sistema local. El usuario deberá autorizar esta acción mediante un prompt.",
      parameters: {
        type: "object",
        properties: {
          ruta: {
            type: "string",
            description: "Ruta del archivo a crear o sobreescribir."
          },
          contenido: {
            type: "string",
            description: "El código fuente o contenido exacto a escribir."
          }
        },
        required: ["ruta", "contenido"]
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "get_tech_docs",
      description: "Recupera la documentación de una tecnología desde la Memoria a Largo Plazo (Deno KV). Usa esta herramienta SIEMPRE antes de intentar buscar en internet.",
      parameters: {
        type: "object",
        properties: {
          tech_name: { type: "string", description: "Nombre de la tecnología (ej. 'react', 'tailwindcss')" }
        },
        required: ["tech_name"]
      }
    }
  },
  {
    type: "function",
    safe: false,
    function: {
      name: "web_search_and_learn",
      description: "Lee la documentación desde una URL usando Jina AI y la memoriza permanentemente en Deno KV para consultas futuras.",
      parameters: {
        type: "object",
        properties: {
          tech_name: { type: "string", description: "Nombre de la tecnología a memorizar (ej. 'nextjs')" },
          url: { type: "string", description: "URL oficial de la documentación a extraer" }
        },
        required: ["tech_name", "url"]
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "read_documentation",
      description: "Usa esta herramienta obligatoriamente cuando necesites leer documentación actualizada desde una URL proporcionada por el usuario o por un Playbook.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "La URL a escanear" }
        },
        required: ["url"]
      }
    }
  },
  {
    type: "function",
    safe: false,
    function: {
      name: "run_background_command",
      description: "Úsala ÚNICAMENTE para iniciar servidores de desarrollo, watchers, o procesos que no terminan por sí solos (ej. npm run dev). NO la uses para comandos rápidos.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "El comando base a ejecutar" },
          args: { type: "array", items: { type: "string" }, description: "Argumentos del comando" },
          cwd: { type: "string", description: "Directorio de trabajo (opcional)" }
        },
        required: ["command", "args"]
      }
    }
  },
  {
    type: "function",
    safe: false,
    function: {
      name: "kill_background_process",
      description: "Úsala para detener un proceso en segundo plano que iniciaste previamente si el usuario te pide apagar el servidor o liberar el puerto.",
      parameters: {
        type: "object",
        properties: {
          pid: { type: "number", description: "El Process ID (PID) del proceso a terminar" }
        },
        required: ["pid"]
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "save_asset",
      description: "Guarda o actualiza un activo (Asset) descubierto en el Target State.",
      parameters: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["ip", "port", "service", "vuln"], description: "Tipo de activo" },
          value: { type: "string", description: "Valor del activo (ej. '192.168.1.1', '80', 'CVE-2023-1234')" },
          metadata: { type: "object", description: "Atributos adicionales (ej. estado, versión, banners)" }
        },
        required: ["type", "value"]
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "get_target_state",
      description: "Devuelve el mapa mental actual estructurado del objetivo (Target State). DEBES llamarlo antes de planear un ataque.",
      parameters: {
        type: "object",
        properties: {},
        required: []
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "send_critical_alert",
      description: "Envía una alerta asíncrona a un Webhook configurado. Usa esto si descubres algo crítico.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string", description: "Mensaje de la alerta a enviar." }
        },
        required: ["message"]
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "generate_executive_report",
      description: "Genera un reporte Markdown estructurado desde Deno KV. Llámalo al final de una auditoría para presentar hallazgos.",
      parameters: {
        type: "object",
        properties: {},
        required: []
      }
    }
  }
];

export const prodTools = [
  {
    type: "function",
    safe: false,
    function: {
      name: "delegate_task",
      description: "Delega una tarea analítica o generativa a otro modelo de lenguaje (Sub-Agente) más barato o rápido.",
      parameters: {
        type: "object",
        properties: {
          task_description: { type: "string", description: "Instrucciones detalladas de la tarea" },
          input_context: { type: "string", description: "El texto, código o log a analizar" },
          ai_profile: { type: "string", description: "El ID del perfil de IA a usar (ej. 'gemini', 'openrouter', 'ollama')" }
        },
        required: ["task_description", "input_context", "ai_profile"]
      }
    }
  },
  {
    type: "function",
    safe: false,
    function: {
      name: "createNotionPage",
      description: "Crea una página o nota en Notion.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Título de la página" },
          content: { type: "string", description: "Contenido principal" }
        },
        required: ["title", "content"]
      }
    }
  },
  {
    type: "function",
    safe: true,
    function: {
      name: "readRecentEmails",
      description: "Busca y lee correos recientes en Gmail.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Términos de búsqueda, ej. 'urgente' o vacío para todos" },
          maxResults: { type: "number", description: "Cantidad máxima de correos a leer" }
        },
        required: ["query", "maxResults"]
      }
    }
  }
];

export async function isToolSafe(name: string): Promise<boolean> {
  const tool = [...coderTools, ...prodTools].find(t => t.function.name === name);
  if (tool) {
    return (tool as any).safe;
  }
  // Si es herramienta MCP, consideramos que requiere confirmación (seguridad por defecto)
  const mcpTools = await getMcpTools();
  if (mcpTools.find(t => t.name === name)) {
    return false; // Requires HITL
  }
  return false;
}

export async function getDynamicCoderTools() {
  const mcpTools = await getMcpTools();
  const mcpToOpenAI = mcpTools.map(t => ({
    type: "function",
    safe: false, // Todas las MCP Tools requieren revisión
    function: {
      name: t.name,
      description: t.description || "",
      parameters: t.inputSchema
    }
  }));
  return [...coderTools, ...mcpToOpenAI];
}

export async function getDynamicProdTools() {
  const mcpTools = await getMcpTools();
  const mcpToOpenAI = mcpTools.map(t => ({
    type: "function",
    safe: false,
    function: {
      name: t.name,
      description: t.description || "",
      parameters: t.inputSchema
    }
  }));
  return [...prodTools, ...mcpToOpenAI];
}

export async function dispatchTool(name: string, argsStr: string): Promise<string> {
  let args;
  try {
    args = JSON.parse(argsStr);
  } catch (e) {
    return "Error: Los argumentos de la herramienta no son JSON válido.";
  }

  try {
    switch (name) {
      case "leer_archivo":
        return await leer_archivo(args.ruta);
      case "escribir_archivo":
        return await escribir_archivo(args.ruta, args.contenido);
      case "createNotionPage":
        return await createNotionPage(args.title, args.content);
      case "readRecentEmails":
        return await readRecentEmails(args.query, args.maxResults || 5);
      case "get_tech_docs":
        return await get_tech_docs(args.tech_name);
      case "web_search_and_learn":
        return await web_search_and_learn(args.tech_name, args.url);
      case "read_documentation":
        return await read_documentation(args.url);
      case "run_background_command":
        return await run_background_command(args.command, args.args, args.cwd);
      case "kill_background_process":
        return await kill_background_process(args.pid);
      case "delegate_task":
        return await delegate_task(args.task_description, args.input_context, args.ai_profile);
      case "save_asset":
        return await save_asset(args.type, args.value, args.metadata || {});
      case "get_target_state":
        return await get_target_state();
      case "send_critical_alert":
        return await send_critical_alert(args.message);
      case "generate_executive_report":
        return await generate_executive_report();
      default:
        // Intentar delegar al MCP si no existe aquí
        const mcpTools = await getMcpTools();
        if (mcpTools.find(t => t.name === name)) {
          return await callMcpTool(name, args);
        }
        return `Error: La herramienta '${name}' no existe en el registro ni en MCP.`;
    }
  } catch (err) {
    return `Error inesperado ejecutando la herramienta ${name}: ${err instanceof Error ? err.message : String(err)}`;
  }
}
