import { findShippedPreset, renderPresetToPng } from "@gcc/node";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export function createServer(): McpServer {
  const server = new McpServer({ name: "gcc-canvas", version: "0.1.0" });
  server.registerTool(
    "ping",
    {
      description: "Gate tool: renders a tiny PNG with the native canvas and echoes the text.",
      inputSchema: z.object({ text: z.string().describe("Text to echo") }),
      outputSchema: z.object({ echoed: z.string(), pngBytes: z.number() }),
    },
    async ({ text }) => {
      const preset = findShippedPreset("noise-field")!.preset;
      const png = await renderPresetToPng(preset, { width: 32 });
      if (!png.ok) return { content: [{ type: "text" as const, text: png.errors.join("; ") }], isError: true };
      return {
        content: [
          { type: "image" as const, data: Buffer.from(png.data).toString("base64"), mimeType: "image/png" },
          { type: "text" as const, text: `pong ${text}` },
        ],
        structuredContent: { echoed: text, pngBytes: png.data.byteLength },
      };
    }
  );
  return server;
}
