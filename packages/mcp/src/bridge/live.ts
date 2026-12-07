import type { BridgeReply, Method } from "@gcc/bridge";

export interface BridgeStatus {
  enabled: boolean;
  listening: boolean;
  connected: boolean;
  paused: boolean;
  port?: number;
  tab?: { connectedAt: string; appVersion: string };
}

export interface LinkInfo {
  link: string;
  port: number;
  webUrl: string;
}

/** What the tool handlers use of the bridge, so tests can use a fake without sockets. */
export interface BridgeLike {
  status(): BridgeStatus;
  /** Starts the listener if needed; with renew, a new token is made and the current tab is dropped. */
  ensureStarted(opts?: { renew?: boolean }): Promise<LinkInfo>;
  /** Never throws; `no_tab`, `busy` and `timeout` come back as `{ ok: false }`. Validates the reply against RESULTS[method]. */
  request(method: Method, params: unknown): Promise<BridgeReply<unknown>>;
}

/** Thrown by `ensureStarted` when the feature is switched off (--no-live). */
export class LiveDisabledError extends Error {
  constructor() {
    super("The live link is switched off on this server (started with --no-live).");
    this.name = "LiveDisabledError";
  }
}
