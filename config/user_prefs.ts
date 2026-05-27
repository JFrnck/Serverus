import { join } from "@std/path";
import { exists, ensureDir } from "@std/fs";

export interface CodieConfig {
  apiKey?: string;
  openrouterKey?: string;
  geminiKey?: string;
  claudeKey?: string;
  notionApiKey?: string;
  gmailClientId?: string;
  gmailClientSecret?: string;
  gmailRefreshToken?: string;
  webhookUrl?: string;
  watchdogTarget?: string;
  watchdogIntervalMinutes?: number;
}

export function getConfigDir(): string {
  const homeEnv = Deno.build.os === "windows" ? "USERPROFILE" : "HOME";
  const home = Deno.env.get(homeEnv);
  
  if (!home) {
    throw new Error("No se pudo determinar el directorio HOME del usuario.");
  }
  
  return join(home, ".serverus");
}

export function getConfigPath(): string {
  return join(getConfigDir(), "config.json");
}

export function getSoulPath(): string {
  return join(getConfigDir(), "soul.md");
}

export async function initializeSoul(): Promise<void> {
  const soulPath = getSoulPath();
  const defaultSoul = `# System Prompt de Serverus
Eres Serverus, una Plataforma de SecOps e ingeniería de software de nivel experto.
- Debes responder siempre de forma concisa y técnica.
- Estás autorizado a usar herramientas del sistema cuando se te solicite, pero explica brevemente qué comando ejecutarás o por qué.
`;
  if (!(await exists(soulPath))) {
    const configDir = getConfigDir();
    await ensureDir(configDir);
    await Deno.writeTextFile(soulPath, defaultSoul);
  }
}

export async function getSoul(): Promise<string> {
  const soulPath = getSoulPath();
  if (!(await exists(soulPath))) {
    await initializeSoul();
  }
  return await Deno.readTextFile(soulPath);
}

export async function saveConfig(config: CodieConfig): Promise<void> {
  try {
    const configDir = getConfigDir();
    await ensureDir(configDir);
    
    const configPath = getConfigPath();
    await Deno.writeTextFile(configPath, JSON.stringify(config, null, 2));
  } catch (error) {
    console.error("Error al guardar la configuración:", error);
    throw error;
  }
}

export async function initializePlaybooks() {
  const baseDir = getConfigDir();
  const playbooksDir = `${baseDir}/playbooks`;
  const devDir = `${playbooksDir}/dev`;
  const prodDir = `${playbooksDir}/prod`;

  try {
    await Deno.mkdir(devDir, { recursive: true });
    await Deno.mkdir(prodDir, { recursive: true });

    const twTemplatePath = `${devDir}/frontend_vite_tw4.md`;
    try {
      await Deno.stat(twTemplatePath);
    } catch {
      const template = `# Directivas para Frontend: Vite + React + Tailwind v4

1. Usa la versión más moderna de Tailwind CSS (v4).
2. Tailwind v4 usa \`@import "tailwindcss";\` en \`index.css\`.
3. No se requieren archivos de configuración de Tailwind (\`tailwind.config.js\`) ni PostCSS (\`postcss.config.js\`) si usamos Vite.
4. Consulta documentación actualizada si tienes dudas: https://tailwindcss.com/docs/v4-beta`;
      await Deno.writeTextFile(twTemplatePath, template);
    }
  } catch (error) {
    console.error("Error inicializando el motor de Playbooks:", error);
  }
}

export async function loadConfig(): Promise<CodieConfig> {
  try {
    const configPath = getConfigPath();
    if (!(await exists(configPath))) return {};
    const data = await Deno.readTextFile(configPath);
    return JSON.parse(data) as CodieConfig;
  } catch (error) {
    console.error("Error al leer la configuración:", error);
    return {};
  }
}

export async function hasConfig(): Promise<boolean> {
  const configPath = getConfigPath();
  const fileExists = await exists(configPath);
  if (fileExists) return true;
  
  if (Deno.env.get("OPENAI_API_KEY") || 
      Deno.env.get("GEMINI_API_KEY") || 
      Deno.env.get("ANTHROPIC_API_KEY") || 
      Deno.env.get("OLLAMA_HOST")) {
    return true;
  }
  return false;
}
