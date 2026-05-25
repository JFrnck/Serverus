import { loadConfig } from "../config/user_prefs.ts";

export async function send_critical_alert(message: string): Promise<string> {
  try {
    const config = await loadConfig();
    const webhookUrl = config.webhookUrl;
    
    if (!webhookUrl) {
      console.warn("\n[NOTIFIER] Alerta crítica generada, pero WEBHOOK_URL no está configurado. Mensaje:", message);
      return "Alerta generada localmente (Webhook no configurado).";
    }
    
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `🚨 **ALERTA CRÍTICA (Serverus):**\n${message}` })
    });
    
    if (!response.ok) {
      return `Error enviando alerta: ${response.statusText}`;
    }
    
    return "Alerta enviada exitosamente al Webhook.";
  } catch (error: any) {
    return `Error en el notificador: ${error.message}`;
  }
}
