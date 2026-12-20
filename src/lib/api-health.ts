import { json } from "./http";

export interface HealthInfo {
  storage: "postgres" | "memory";
  durable: boolean;
  ai: boolean;
  payments: { enabled: boolean; reason?: string };
}

/** GET /api/health: what this deployment is actually running on. Contains no secrets. */
export function handleHealth(info: HealthInfo): Response {
  return json({ ok: true, ...info, ...(info.durable ? {} : { warning: "In-memory storage: data is lost on restart and not shared between instances." }) });
}
