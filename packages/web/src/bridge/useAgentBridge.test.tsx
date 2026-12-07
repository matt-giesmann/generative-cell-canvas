import { StrictMode, useReducer, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { SHIPPED_PRESETS } from "@gcc/core";
import { initialState, reducer, type Action } from "../state/editorState";
import { useFrameState } from "../useFrame";
import { FakeSocket, WELCOME } from "../test/fakeSocket";
import { useAgentBridge } from "./useAgentBridge";

const TOKEN = "tok_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123";
const preset = (i = 1) => JSON.parse(JSON.stringify(SHIPPED_PRESETS[i])) as Record<string, unknown>;

function useHarness(dispatchSpy: (a: Action) => void) {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState());
  const { result, pending } = useFrameState(state, 0);
  const spied = (a: Action) => {
    dispatchSpy(a);
    dispatch(a);
  };
  const bridge = useAgentBridge({ state, dispatch: spied, result, pending, name: "", createSocket: FakeSocket.create });
  return { state, bridge, user: dispatch };
}

function mount(wrapper?: ({ children }: { children: ReactNode }) => ReactNode) {
  const spy = vi.fn();
  const view = renderHook(() => useHarness(spy), { wrapper });
  return { ...view, spy };
}
function connectAndWelcome(view: ReturnType<typeof mount>) {
  act(() => view.result.current.bridge.connect({ port: 4321, token: TOKEN }));
  const socket = FakeSocket.last();
  act(() => {
    socket.open();
    socket.receive(WELCOME);
  });
  return socket;
}
const responses = (s: FakeSocket) => s.sentJson().filter((m) => m.type === "response");
const request = (s: FakeSocket, id: string, method: string, params: unknown) =>
  act(() => s.receive({ type: "request", id, method, params }));

afterEach(() => FakeSocket.reset());

describe("nothing connects by itself", () => {
  it("creates no socket on mount", () => {
    const view = mount();
    expect(FakeSocket.instances).toHaveLength(0);
    expect(view.result.current.bridge.status.phase).toBe("idle");
  });

  it("creates no socket on mount or re-render under StrictMode", () => {
    const view = mount(({ children }) => <StrictMode>{children}</StrictMode>);
    view.rerender();
    act(() => view.result.current.user({ type: "setSeed", seed: 42 }));
    expect(FakeSocket.instances).toHaveLength(0);
  });

  it("creates exactly one socket per connect, also under StrictMode", () => {
    const view = mount(({ children }) => <StrictMode>{children}</StrictMode>);
    act(() => view.result.current.bridge.connect({ port: 4321, token: TOKEN }));
    expect(FakeSocket.instances).toHaveLength(1);
    expect(view.result.current.bridge.status.phase).toBe("connecting");
  });
});

describe("a connected tab", () => {
  it("shows connected after the welcome", () => {
    const view = mount();
    connectAndWelcome(view);
    expect(view.result.current.bridge.status).toEqual({ phase: "connected" });
  });

  it("applies set_preset and replies after the state committed, with the new revision", async () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    request(socket, "r1", "set_preset", { preset: preset(1) });
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    const reply = responses(socket)[0] as { id: string; ok: boolean; result: { revision: number } };
    expect(reply).toMatchObject({ id: "r1", ok: true, result: { revision: 1 } });
    expect(view.result.current.state.revision).toBe(1);
    expect(view.result.current.state.seed).toBe(SHIPPED_PRESETS[1].seed);
  });

  it("answers get_state from the current state, including an edit the user just made", async () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    act(() => view.result.current.user({ type: "setSeed", seed: 77 }));
    request(socket, "r1", "get_state", {});
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: true, result: { revision: 1, preset: { seed: 77 } } });
  });

  it("handles two requests in order", async () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    request(socket, "r1", "set_preset", { preset: preset(1) });
    request(socket, "r2", "get_state", {});
    await waitFor(() => expect(responses(socket)).toHaveLength(2));
    expect(responses(socket).map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(responses(socket)[1]).toMatchObject({ result: { revision: 1, undoAvailable: true } });
  });

  it("canUndo and undo(): the agent's push can be taken back, and a user edit removes the offer", async () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    expect(view.result.current.bridge.canUndo).toBe(false);
    request(socket, "r1", "set_preset", { preset: preset(1) });
    await waitFor(() => expect(view.result.current.bridge.canUndo).toBe(true));
    expect(view.result.current.bridge.lastActivity).not.toBeNull();
    act(() => view.result.current.bridge.undo());
    expect(view.result.current.bridge.lastActivity).toBeNull();
    expect(view.result.current.state.seed).toBe(initialState().seed);
    expect(view.result.current.bridge.canUndo).toBe(false);

    request(socket, "r2", "set_preset", { preset: preset(1) });
    await waitFor(() => expect(view.result.current.bridge.canUndo).toBe(true));
    act(() => view.result.current.user({ type: "setSeed", seed: 3 }));
    expect(view.result.current.bridge.canUndo).toBe(false);
  });

  it("pausing sets the flag, tells the server, and refuses set_preset without touching the reducer", async () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    act(() => view.result.current.bridge.setPaused(true));
    expect(view.result.current.bridge.paused).toBe(true);
    expect(socket.sentJson().at(-1)).toEqual({ type: "event", name: "paused", paused: true });
    view.spy.mockClear();
    request(socket, "r1", "set_preset", { preset: preset(1) });
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: false, error: { code: "paused" } });
    expect(view.spy).not.toHaveBeenCalled();
    expect(view.result.current.state.revision).toBe(0);
    // reads still work
    request(socket, "r2", "get_state", {});
    await waitFor(() => expect(responses(socket)).toHaveLength(2));
    expect(responses(socket)[1]).toMatchObject({ ok: true, result: { paused: true } });
    act(() => view.result.current.bridge.setPaused(false));
    expect(socket.sentJson().at(-1)).toEqual({ type: "event", name: "paused", paused: false });
  });

  it("a stale baseRevision gets stale_revision with the current revision", async () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    act(() => view.result.current.user({ type: "setSeed", seed: 9 }));
    request(socket, "r1", "set_preset", { preset: preset(1), baseRevision: 0 });
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: false, error: { code: "stale_revision", data: { currentRevision: 1 } } });
    expect(view.result.current.state.seed).toBe(9);
  });

  it("disconnect() closes the socket and resets the status and the pause", () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    act(() => view.result.current.bridge.setPaused(true));
    act(() => view.result.current.bridge.disconnect());
    expect(socket.closed?.code).toBe(1000);
    expect(view.result.current.bridge.status).toEqual({ phase: "closed", reason: "user" });
    expect(view.result.current.bridge.paused).toBe(false);
  });

  it("unmounting closes the socket", () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    view.unmount();
    expect(socket.closed?.code).toBe(1000);
  });

  it("after a server close the status shows the reason, and a new connect() works", () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    act(() => socket.serverClose(4410));
    expect(view.result.current.bridge.status).toEqual({ phase: "closed", reason: "renewed" });
    act(() => view.result.current.bridge.connect({ port: 4321, token: TOKEN }));
    expect(FakeSocket.instances).toHaveLength(2);
    expect(view.result.current.bridge.status.phase).toBe("connecting");
  });

  it("does not reconnect after a server close", () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    act(() => socket.serverClose(1006));
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("a request that is still waiting when the connection is lost does not break the next connection", async () => {
    const view = mount();
    const socket = connectAndWelcome(view);
    act(() => socket.serverClose(1001));
    const second = connectAndWelcome(view);
    request(second, "r1", "get_state", {});
    await waitFor(() => expect(responses(second)).toHaveLength(1));
  });
});
