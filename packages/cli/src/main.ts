import { parseArgv } from "./args";
import { listCommand } from "./commands/list";
import { renderCommand } from "./commands/render";
import { validateCommand } from "./commands/validate";
import { helpText, usageHint } from "./help";
import type { Io } from "./io";
import { VERSION } from "./version";

/**
 * Run the CLI: parse, dispatch, print. Returns the exit code (0 ok, 1 failed, 2 usage error). Never calls
 * `process.exit` and never reads `process` itself, so the tests call it directly with a fake `Io`.
 */
export async function run(argv: string[], io: Io): Promise<number> {
  const parsed = parseArgv(argv);
  try {
    switch (parsed.kind) {
      case "help":
        await io.stdout.write(helpText(parsed.command));
        return 0;
      case "version":
        await io.stdout.write(`${VERSION}\n`);
        return 0;
      case "usage-error":
        await io.stderr.write(`error: ${parsed.message}\n${usageHint(parsed.command)}`);
        return 2;
      case "validate":
        return await validateCommand(parsed, io);
      case "list":
        return await listCommand(parsed, io);
      case "render":
        return await renderCommand(parsed, io);
      default: {
        const never: never = parsed;
        throw new Error(`unhandled command ${JSON.stringify(never)}`);
      }
    }
  } catch (err) {
    try {
      await io.stderr.write(`error: unexpected failure: ${err instanceof Error ? err.message : String(err)}\n`);
    } catch {
      // stderr is gone too (a closed pipe): nothing more to do.
    }
    return 1;
  }
}
