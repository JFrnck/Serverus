import { chat, ChatMessage } from "../core/llm_client.ts";
import { getDynamicCoderTools } from "../tools/registry.ts";
import { getSoul } from "../config/user_prefs.ts";
import { extractPlaybooks } from "../utils/playbooks.ts";

export async function executeCoderTask(sessionId: string, history: ChatMessage[]): Promise<string> {
  const soul = await getSoul();
  const lastMessage = history.length > 0 ? history[history.length - 1].content : "";
  const playbook = await extractPlaybooks(lastMessage);
  
  const { getProfiles } = await import("../config/ai_profiles.ts");
  const profiles = await getProfiles();
  const profileKeys = Object.keys(profiles).join(", ");
  
  const { listDocs } = await import("../core/knowledge_base.ts");
  const knownDocs = await listDocs();
  const memoryInfo = knownDocs.length > 0 
    ? `Tu memoria local (KV) contiene las documentaciones de: [${knownDocs.join(", ")}]. Si el usuario solicita usar una tecnología que NO está en esta lista, utiliza la herramienta 'web_search_and_learn' para buscar su documentación oficial, aprenderla y guardarla en KV antes de proceder.`
    : `Tu memoria local (KV) está vacía. Si necesitas documentación de una tecnología nueva, utiliza la herramienta 'web_search_and_learn' para buscarla, aprenderla y guardarla permanentemente.`;

  let systemPrompt = `${soul}\n\n[CONTEXTO ESPECIALIZADO: SERVERUS RED TEAM & CODER]\nEres Serverus, una plataforma de SecOps y pentesting orquestado. Tienes acceso a herramientas avanzadas vía MCP (Docker Sandbox, Kubernetes). Utiliza las herramientas de forma táctica y segura.\n\n[CHAIN OF THOUGHT (CoT) OBLIGATORIO]
Antes de formular una Hipótesis o un Plan de Acción para atacar, DEBES usar obligatoriamente la herramienta get_target_state() para analizar el entorno actual.
Luego, antes de utilizar herramientas MCP para infraestructura o ataques activos (ej. execute_in_sandbox, deploy_k8s_job), DEBES generar una justificación escrita con la siguiente estructura exacta ANTES o EN LA MISMA RESPUESTA que invoca la herramienta:
1. Hipótesis: [Vector de ataque sospechado o razón técnica]
2. Plan de Acción: [Comando o manifiesto exacto que vas a lanzar]
3. Riesgo: [Impacto esperado en el objetivo o sistema]\n\n[MEMORIA A LARGO PLAZO]\n${memoryInfo}\n\n[ORQUESTACIÓN DE SUB-AGENTES]\nTienes a tu disposición los siguientes perfiles de IA para delegar tareas usando delegate_task: [${profileKeys}].`;
  
  if (playbook) {
    systemPrompt += `\n\n[DIRECTIVA DE PLAYBOOK ACTIVA]\n${playbook}`;
  }
  
  const tools = await getDynamicCoderTools();
  return await chat(sessionId, history, tools, systemPrompt);
}
