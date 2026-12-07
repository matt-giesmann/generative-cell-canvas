import type { EventEmitter } from "node:events";

export interface ShutdownDeps {
  /** The process's standard input. 'end' only fires while it is flowing; the SDK's stdio transport keeps it flowing. */
  stdin: EventEmitter;
  /** Where SIGINT and SIGTERM arrive (the process). */
  proc: EventEmitter;
  bridge: { stop(): Promise<void> };
  /** The handle `serveStdio` returned. */
  handle: { close(): Promise<void> };
  /** Give the signal back to the operating system once cleanup is done (so the exit status is the usual one). */
  reraise: (signal: "SIGINT" | "SIGTERM") => void;
}

const SIGNALS = ["SIGINT", "SIGTERM"] as const;

/**
 * Close the live-link listener when the host goes away. A listening socket is a keep-alive handle (and an open
 * tab would hold the process), so without this the server would outlive its host. Returns a function that removes
 * the hooks (tests).
 */
export function installShutdown(d: ShutdownDeps): () => void {
  const onStdin = () => void d.bridge.stop();
  const handlers = SIGNALS.map((signal) => {
    const fn = () => {
      void (async () => {
        try {
          await d.handle.close();
        } catch {
          // closing the transport is best effort here; the listener must still be stopped
        }
        await d.bridge.stop();
        d.reraise(signal);
      })();
    };
    d.proc.once(signal, fn);
    return [signal, fn] as const;
  });
  d.stdin.once("end", onStdin);
  d.stdin.once("close", onStdin);
  return () => {
    d.stdin.off("end", onStdin);
    d.stdin.off("close", onStdin);
    for (const [signal, fn] of handlers) d.proc.off(signal, fn);
  };
}
