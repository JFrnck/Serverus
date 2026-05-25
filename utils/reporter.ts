import { get_target_state } from "../core/target_state.ts";

export async function generate_executive_report(): Promise<string> {
  try {
    const stateStr = await get_target_state();
    const state = JSON.parse(stateStr);
    
    const ipsCount = Object.keys(state.ip || {}).length;
    const vulnCount = Object.keys(state.vuln || {}).length;
    const servicesCount = Object.keys(state.service || {}).length;
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `executive_report_${timestamp}.md`;
    const filepath = `./outputs/${filename}`;
    
    let report = `# Reporte Ejecutivo de Seguridad - Serverus\n\n`;
    report += `Fecha de generación: ${new Date().toLocaleString()}\n\n`;
    
    report += `## Resumen Estadístico\n`;
    report += `- **IPs Descubiertas:** ${ipsCount}\n`;
    report += `- **Servicios Abiertos:** ${servicesCount}\n`;
    report += `- **Vulnerabilidades Críticas:** ${vulnCount}\n\n`;
    
    report += `## Vulnerabilidades Identificadas\n`;
    if (vulnCount > 0) {
      for (const [key, meta] of Object.entries(state.vuln || {})) {
        report += `- **${key}**: \`${JSON.stringify(meta)}\`\n`;
      }
    } else {
      report += `No se reportaron vulnerabilidades.\n`;
    }
    
    report += `\n## Servicios Expuestos\n`;
    if (servicesCount > 0) {
      for (const [key, meta] of Object.entries(state.service || {})) {
        report += `- **${key}**: \`${JSON.stringify(meta)}\`\n`;
      }
    } else {
      report += `No se reportaron servicios.\n`;
    }
    
    report += `\n## Infraestructura (IPs)\n`;
    if (ipsCount > 0) {
      for (const [key, meta] of Object.entries(state.ip || {})) {
        report += `- **${key}**: \`${JSON.stringify(meta)}\`\n`;
      }
    } else {
      report += `No se reportaron IPs.\n`;
    }
    
    await Deno.mkdir("./outputs", { recursive: true });
    await Deno.writeTextFile(filepath, report);
    
    return `Reporte ejecutivo generado con éxito en ${filepath}`;
  } catch (error: any) {
    return `Error generando reporte: ${error.message}`;
  }
}
