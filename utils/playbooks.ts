import { colors } from "@cliffy/ansi/colors";
import { getConfigDir } from "../config/user_prefs.ts";
import { exists } from "@std/fs";

export async function extractPlaybooks(userInput: string): Promise<string | null> {
  const words = userInput.split(/\s+/);
  // Extrayendo comandos que inician con / (ej. /front -> front) pero ignorando comandos como /edit
  const ignoreList = ["edit", "code"];
  const slashCommands = words
    .filter(w => w.startsWith("/") && w.length > 1)
    .map(w => w.substring(1))
    .filter(cmd => !ignoreList.includes(cmd.toLowerCase()));
  
  if (slashCommands.length === 0) return null;
  
  const baseDir = getConfigDir();
  const devDir = `${baseDir}/playbooks/dev`;
  const prodDir = `${baseDir}/playbooks/prod`;
  
  let combinedPlaybook = "";
  
  for (const cmd of slashCommands) {
    const filename = `${cmd}.md`;
    let content = "";
    
    if (await exists(`${devDir}/${filename}`)) {
      content = await Deno.readTextFile(`${devDir}/${filename}`);
    } else if (await exists(`${prodDir}/${filename}`)) {
      content = await Deno.readTextFile(`${prodDir}/${filename}`);
    }
    
    if (content) {
      console.log(colors.cyan(`\n[+] Directiva cargada: /${cmd}`));
      combinedPlaybook += `\n--- Playbook: ${cmd} ---\n${content}\n`;
    }
  }
  
  return combinedPlaybook.length > 0 ? combinedPlaybook : null;
}
