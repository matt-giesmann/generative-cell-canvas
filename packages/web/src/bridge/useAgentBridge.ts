import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch } from "react";
import type { FrameResult } from "../evaluate";
import type { Action, AgentOutcome, EditorState } from "../state/editorState";
import { useFrameInput } from "../useFrame";
import { BridgeFailure, createBridgeClient, type BridgeClient, type ClientState, type SocketLike } from "./client";
import { createHandlers, type AgentRequest } from "./handlers";
import { summarizeEdits } from "./summarize";

/** How long a request waits for the reducer's answer before the tab gives up (it should take one render). */
const OUTCOME_TIMEOUT_MS = 5000;
const APP_VERSION = "0.0.0";

export interface AgentBridgeOptions {
  state: EditorState;
  dispatch: Dispatch<Action>;
  result: FrameResult;
  pending: boolean;
  /** The Presets panel's name field. */
  name: string;
  /** Tests inject a fake; the default is the browser's WebSocket. */
  createSocket?: (url: string) => SocketLike;
}

export interface AgentBridge {
  status: ClientState;
  paused: boolean;
  /** The agent's last change is still the latest thing that happened to the scene. */
  canUndo: boolean;
  lastActivity: { summary: string; at: number } | null;
  /** Opens the connection. The ONLY way a socket is created: nothing connects by itself. */
  connect(link: { port: number; token: string }): void;
  disconnect(): void;
  setPaused(paused: boolean): void;
  undo(): void;
}

export function useAgentBridge({ state, dispatch, result, pending, name, createSocket }: AgentBridgeOptions): AgentBridge {
  const input = useFrameInput(state);
  const [status, setStatus] = useState<ClientState>({ phase: "idle" });
  const [paused, setPausedState] = useState(false);
  const [lastActivity, setLastActivity] = useState<AgentBridge["lastActivity"]>(null);

  const live = useRef({ state, input, result, pending, name });
  const pausedRef = useRef(false);
  const dispatchRef = useRef(dispatch);
  const clientRef = useRef<BridgeClient | null>(null);
  const counter = useRef(0);
  const waiters = useRef(new Map<string, { resolve: (o: AgentOutcome) => void; reject: (e: unknown) => void; timer: ReturnType<typeof setTimeout> }>());

  // Refs hold the latest committed values for the handlers; layout effects run before the passive effect that resolves waiters.
  useLayoutEffect(() => {
    live.current = { state, input, result, pending, name };
    dispatchRef.current = dispatch;
  });

  // The reducer's answer to an agent request arrives through the committed state.
  useEffect(() => {
    const outcome = state.agentOutcome;
    if (!outcome) return;
    const waiter = waiters.current.get(outcome.requestId);
    if (!waiter) return;
    waiters.current.delete(outcome.requestId);
    clearTimeout(waiter.timer);
    waiter.resolve(outcome);
  }, [state.agentOutcome]);

  const runAgent = useCallback((action: AgentRequest) => {
    const requestId = `a${++counter.current}`;
    return new Promise<AgentOutcome>((resolve, reject) => {
      const timer = setTimeout(() => {
        waiters.current.delete(requestId);
        reject(new BridgeFailure("internal", "The tab did not finish applying the change in time."));
      }, OUTCOME_TIMEOUT_MS);
      waiters.current.set(requestId, { resolve, reject, timer });
      dispatchRef.current({ ...action, requestId });
    }).then((outcome) => {
      // An all-no-op batch changed nothing, so it is not "the last change".
      if (outcome.ok && !outcome.warnings.some((w) => w.startsWith("The edits changed nothing"))) {
        const summary = action.type === "applyAgentEdits" ? summarizeEdits(action.edits) : "The agent replaced the scene with a preset.";
        setLastActivity({ summary, at: Date.now() });
      }
      return outcome;
    });
  }, []);

  const connect = useCallback(
    ({ port, token }: { port: number; token: string }) => {
      clientRef.current?.disconnect();
      const handler = createHandlers({
        snapshot: () => live.current,
        paused: () => pausedRef.current,
        runAgent,
        now: () => Date.now(),
      });
      const client = createBridgeClient({
        port,
        token,
        createSocket,
        handler,
        version: APP_VERSION,
        onState: (next) => {
          if (clientRef.current !== client) return; // a client that was replaced
          setStatus(next);
          if (next.phase === "connected" && pausedRef.current) client.sendPaused(true);
          if (next.phase === "closed") {
            pausedRef.current = false; // the pause only means something while connected
            setPausedState(false);
          }
        },
      });
      clientRef.current = client;
      client.connect();
    },
    [createSocket, runAgent]
  );

  const disconnect = useCallback(() => clientRef.current?.disconnect(), []);

  const setPaused = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPausedState(next);
    clientRef.current?.sendPaused(next);
  }, []);

  const undo = useCallback(() => {
    dispatchRef.current({ type: "undoAgent" });
    setLastActivity(null); // the change it described is gone
  }, []);

  useEffect(
    () => () => {
      clientRef.current?.disconnect();
      for (const w of waiters.current.values()) clearTimeout(w.timer);
      waiters.current.clear();
    },
    []
  );

  return {
    status,
    paused,
    canUndo: state.agentUndo !== null && state.agentUndo.afterRevision === state.revision,
    lastActivity,
    connect,
    disconnect,
    setPaused,
    undo,
  };
}
