import { readFileSync } from "node:fs";
import { readPngHeader } from "@gcc/node";
import { afterEach, describe, expect, it } from "vitest";
import { type Connected, connect, MCP_PATH } from "./testing/helpers";

let running: Connected | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

describe("the built bundle (SDK gate)", () => {
  it("is one ESM file with a node shebang that imports the SDK and the native canvas at run time", () => {
    const source = readFileSync(MCP_PATH, "utf8");
    expect(source.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(source.lastIndexOf("#!")).toBe(0);
    expect(source).toContain("@modelcontextprotocol/server/stdio");
    expect(source).not.toContain("node_modules/@modelcontextprotocol"); // the SDK is not bundled
  });

  it("lists a tool whose schema descriptions survive the bundle", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    const ping = tools.find((t) => t.name === "ping");
    expect(ping).toBeDefined();
    const props = (ping!.inputSchema as { properties: Record<string, { description?: string }> }).properties;
    expect(props.text.description).toBe("Text to echo");
  });

  it("calls a tool: image block, text block, structured content, and the native canvas works from the bundle", async () => {
    running = await connect();
    const result = await running.client.callTool({ name: "ping", arguments: { text: "hi" } });
    expect(result.isError).toBeFalsy();
    const content = result.content as Array<{ type: string; data?: string; mimeType?: string; text?: string }>;
    expect(content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
    const png = Buffer.from(content[0].data!, "base64");
    expect(readPngHeader(png)).toMatchObject({ width: 32 });
    expect(content[1]).toEqual({ type: "text", text: "pong hi" });
    expect(result.structuredContent).toEqual({ echoed: "hi", pngBytes: png.byteLength });
  });

  it("answers a bad argument with an isError result, not a protocol error", async () => {
    running = await connect();
    const result = await running.client.callTool({ name: "ping", arguments: { text: 5 } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("text");
  });

  it("writes its start-up line to stderr", async () => {
    running = await connect();
    await running.client.listTools();
    expect(running.stderr()).toContain("ready on stdio");
  });
});
