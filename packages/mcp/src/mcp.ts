#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server";

serveStdio(() => createServer());
console.error("gcc-canvas-mcp gate server ready on stdio");
