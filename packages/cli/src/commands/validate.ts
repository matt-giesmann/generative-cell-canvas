import { resolve } from "node:path";
import { readPresetFileText, validatePresetText, type Failure } from "@gcc/node";
import type { ValidateArgs } from "../args";
import { describeProblems } from "../format";
import type { Io } from "../io";

/** Read the text of a preset from a file path or "-" (stdin). */
export async function readInputText(input: string, io: Io): Promise<{ ok: true; text: string } | Failure> {
  if (input === "-") return { ok: true, text: Buffer.from(await io.stdin()).toString("utf8") };
  return readPresetFileText(resolve(io.cwd, input));
}

export async function validateCommand(args: ValidateArgs, io: Io): Promise<number> {
  const label = args.input === "-" ? "<stdin>" : args.input;
  const read = await readInputText(args.input, io);
  const result = read.ok ? validatePresetText(read.text) : read;

  if (result.ok) {
    const { preset } = result;
    if (args.json) {
      const doc = {
        ok: true,
        file: label,
        ...(preset.name !== undefined ? { name: preset.name } : {}),
        grid: preset.grid,
        layers: preset.layers.length,
        sliders: preset.sliders.length,
        errors: [] as string[],
      };
      await io.stdout.write(`${JSON.stringify(doc, null, 2)}\n`);
    } else {
      const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
      await io.stdout.write(
        `OK ${label}: ${preset.name ?? "(unnamed)"}, ${preset.grid.kind} grid ${preset.grid.cols} x ${preset.grid.rows}, ${plural(preset.layers.length, "layer")}, ${plural(preset.sliders.length, "slider")}\n`
      );
    }
    return 0;
  }

  if (args.json) {
    await io.stdout.write(`${JSON.stringify({ ok: false, file: label, kind: result.kind, errors: result.errors }, null, 2)}\n`);
  } else {
    const [first, ...others] = describeProblems(label, result.errors);
    await io.stderr.write([`error: ${first}`, ...others].join("\n") + "\n");
  }
  return 1;
}
