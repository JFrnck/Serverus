import { ensureDir } from "@std/fs";

await ensureDir("./core_data");
const kv = await Deno.openKv("./core_data/target_state.db");

export async function save_asset(type: "ip" | "port" | "service" | "vuln", value: string, metadata: object = {}) {
  const key = ["target", type, value];
  
  const existing = await kv.get(key);
  let mergedMeta = metadata;
  if (existing.value) {
    mergedMeta = { ...(existing.value as object), ...metadata };
  }
  
  await kv.set(key, mergedMeta);
  return `Asset ${type}:${value} guardado/actualizado con éxito.`;
}

export async function get_target_state() {
  const entries = kv.list({ prefix: ["target"] });
  const state: any = { ip: {}, port: {}, service: {}, vuln: {} };
  
  for await (const entry of entries) {
    const type = entry.key[1] as string;
    const value = entry.key[2] as string;
    if (!state[type]) state[type] = {};
    state[type][value] = entry.value;
  }
  
  return JSON.stringify(state, null, 2);
}
