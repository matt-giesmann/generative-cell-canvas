/** Whether the agent options (Agent link panel, badge, live bridge) are available in this build. */
export function resolveAgentEnabled(flag: string | undefined, dev: boolean): boolean {
  const v = flag?.trim().toLowerCase();
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return dev;
}

export const AGENT_ENABLED = resolveAgentEnabled(import.meta.env.VITE_ENABLE_AGENT, import.meta.env.DEV);
