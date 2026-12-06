import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { PRESET_LIMITS, type Preset } from "@gcc/core";
import {
  describeFsError, failure, findShippedPreset, listShippedPresets, loadPresetFile, parsePresetText, renderPresetToPng,
  renderPresetToSvg, type Failure, type LoadResult, type RenderOptions, type RenderResult,
} from "@gcc/node";
import type { RenderArgs } from "../args";
import { describeProblems, formatSize } from "../format";
import type { Io, Sink } from "../io";

type Source = { kind: "file"; path: string } | { kind: "stdin" } | { kind: "shipped"; preset: Preset };

/** One thing to render: where the preset comes from, how the user named it, and what its output file is called. */
interface Job {
  label: string;
  source: Source;
  baseName: string;
}

type Resolved = { ok: true; jobs: Job[] } | { ok: false; code: number; message: string };

async function writeLines(sink: Sink, lines: string[]): Promise<void> {
  if (lines.length > 0) await sink.write(`${lines.join("\n")}\n`);
}

/** Output file name stem for an input path: `x.gcc.json` and `x.json` both give `x`. */
function stemOf(path: string): string {
  const stem = basename(path).replace(/(\.gcc)?\.json$/i, "");
  return stem === "" ? "preset" : stem;
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false; // a missing file is reported when it is read
  }
}

/** What is at a path: nothing, a file (or anything else that is not a directory) or a directory. */
async function whatIsAt(path: string): Promise<"nothing" | "file" | "directory"> {
  try {
    return (await stat(path)).isDirectory() ? "directory" : "file";
  } catch {
    return "nothing";
  }
}

/** True when both paths are the same file: equal after resolving (case-insensitively on Windows), or the same inode. */
async function sameFile(a: string, b: string): Promise<boolean> {
  const fold = (p: string) => (process.platform === "win32" ? resolve(p).toLowerCase() : resolve(p));
  if (fold(a) === fold(b)) return true;
  try {
    const [x, y] = await Promise.all([stat(a), stat(b)]);
    return x.ino !== 0 && x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

/** The input file that `target` would overwrite, if any. */
async function inputOverwrittenBy(target: string, jobs: Job[]): Promise<Job | undefined> {
  for (const job of jobs) if (job.source.kind === "file" && (await sameFile(job.source.path, target))) return job;
  return undefined;
}

/** The refusal text for an output that exists and may not be replaced, or null when writing is fine. */
async function existingOutputProblem(target: string, shown: string, force: boolean): Promise<string | null> {
  const found = await whatIsAt(target);
  if (found === "directory") return `'${shown}' is a directory; give a file name`;
  if (found === "file" && !force) return `'${shown}' already exists (use --force to overwrite)`;
  return null;
}

/** Turn the inputs into jobs: shipped presets by name, stdin, files, and the `*.json` files of directories. */
async function resolveJobs(args: RenderArgs, io: Io): Promise<Resolved> {
  const jobs: Job[] = [];
  for (const input of args.inputs) {
    if (input === "-") {
      jobs.push({ label: "<stdin>", source: { kind: "stdin" }, baseName: "stdin" });
      continue;
    }
    const path = resolve(io.cwd, input);
    if (!(await isDirectory(path))) {
      jobs.push({ label: input, source: { kind: "file", path }, baseName: stemOf(path) });
      continue;
    }
    const names = (await readdir(path)).filter((n) => /\.json$/i.test(n)).sort();
    let found = 0;
    for (const name of names) {
      const file = join(path, name);
      if (await isDirectory(file)) continue;
      found++;
      jobs.push({ label: join(input, name), source: { kind: "file", path: file }, baseName: stemOf(file) });
    }
    if (found === 0) return { ok: false, code: 1, message: `no .json files found in '${input}'` };
  }
  for (const query of args.presets) {
    const found = findShippedPreset(query);
    if (!found) {
      const names = listShippedPresets().map((p) => p.slug).join(", ");
      return { ok: false, code: 2, message: `unknown preset '${query}'. Available presets: ${names}` };
    }
    jobs.push({ label: found.slug, source: { kind: "shipped", preset: found.preset }, baseName: found.slug });
  }
  return { ok: true, jobs };
}

async function loadJob(job: Job, io: Io): Promise<LoadResult> {
  switch (job.source.kind) {
    case "shipped":
      return { ok: true, preset: job.source.preset };
    case "file":
      return loadPresetFile(job.source.path);
    case "stdin":
      return parsePresetText(Buffer.from(await io.stdin()).toString("utf8"));
  }
}

async function renderJob(job: Job, args: RenderArgs, io: Io): Promise<RenderResult> {
  const loaded = await loadJob(job, io);
  if (!loaded.ok) return loaded;
  const options: RenderOptions = {
    width: args.width,
    transparent: args.transparent,
    seed: args.seed,
    maxCellLayers: args.maxCellLayers,
  };
  return args.format === "png" ? renderPresetToPng(loaded.preset, options) : renderPresetToSvg(loaded.preset, options);
}

/** The problem lines for a failure, plus a hint when the work limit was hit. */
function problemLines(label: string, f: Failure): string[] {
  const lines = describeProblems(label, f.errors);
  if (f.kind === "limit" && f.errors[0]?.startsWith("Too much work")) {
    lines.push(`  raise the limit with --max-cell-layers N (the preset format allows up to ${PRESET_LIMITS.cellLayers.toLocaleString("en-US")})`);
  }
  return lines;
}

/** Write `data` to `target` (creating directories). Without `force` an existing file is never replaced. */
async function writeOutput(target: string, shown: string, data: Uint8Array, force: boolean): Promise<Failure | null> {
  try {
    await mkdir(dirname(target), { recursive: true });
  } catch (err) {
    // mkdir reports EEXIST when a path component is a file (Windows); say what is wrong.
    const code = (err as NodeJS.ErrnoException | null)?.code;
    return failure("io", `cannot write '${shown}': ${code === "EEXIST" ? describeFsError({ code: "ENOTDIR" }) : describeFsError(err)}`);
  }
  try {
    await writeFile(target, data, { flag: force ? "w" : "wx" });
    return null;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    const why = code === "EEXIST" && !force ? "already exists (use --force to overwrite)" : describeFsError(err);
    return failure("io", `cannot write '${shown}': ${why}`);
  }
}

async function renderSingle(args: RenderArgs, jobs: Job[], io: Io): Promise<number> {
  const job = jobs[0];
  const shown = args.output as string;
  const toStdout = shown === "-";
  if (toStdout && args.format === "png" && io.stdoutIsTty) {
    await io.stderr.write("error: refusing to write a PNG to a terminal; redirect the output or use -o FILE\n");
    return 1;
  }
  const target = toStdout ? "" : resolve(io.cwd, shown);
  if (!toStdout) {
    if (await inputOverwrittenBy(target, jobs)) {
      await io.stderr.write(`error: the output '${shown}' is the input file; choose another output name\n`);
      return 2;
    }
    const problem = await existingOutputProblem(target, shown, args.force);
    if (problem) {
      await io.stderr.write(`error: ${problem}\n`);
      return 1;
    }
  }
  const result = await renderJob(job, args, io);
  if (!result.ok) {
    const [first, ...others] = problemLines(job.label, result);
    await writeLines(io.stderr, [`error: ${first}`, ...others]);
    return 1;
  }
  await writeLines(io.stderr, result.warnings.map((w) => `warning: ${w}`));
  if (toStdout) {
    await io.stdout.write(result.data);
    return 0;
  }
  const failed = await writeOutput(target, shown, result.data, args.force);
  if (failed) {
    await io.stderr.write(`error: ${failed.errors[0]}\n`);
    return 1;
  }
  await io.stdout.write(`wrote ${shown} (${result.width} x ${result.height} px, ${formatSize(result.data.length)})\n`);
  return 0;
}

async function renderBatch(args: RenderArgs, jobs: Job[], io: Io): Promise<number> {
  const outDir = args.outDir as string;
  const fileNameOf = (job: Job) => `${job.baseName}.${args.format}`;

  // Two inputs with the same output name (compared case-insensitively, as Windows does) would overwrite each other.
  const seen = new Map<string, string>();
  for (const job of jobs) {
    const key = fileNameOf(job).toLowerCase();
    const first = seen.get(key);
    if (first !== undefined) {
      await io.stderr.write(`error: '${first}' and '${job.label}' would both be written to '${fileNameOf(job)}'; rename one or render them separately\n`);
      return 2;
    }
    seen.set(key, job.label);
  }

  // An output must never replace an input file (checked for all jobs before anything is written).
  for (const job of jobs) {
    const shown = join(outDir, fileNameOf(job));
    const hit = await inputOverwrittenBy(resolve(io.cwd, shown), jobs);
    if (hit) {
      await io.stderr.write(`error: the output '${shown}' is the input file '${hit.label}'; choose another output directory\n`);
      return 2;
    }
  }

  let rendered = 0;
  for (const job of jobs) {
    const shown = join(outDir, fileNameOf(job));
    const target = resolve(io.cwd, shown);
    const problem = await existingOutputProblem(target, shown, args.force);
    if (problem) {
      await writeLines(io.stderr, [`FAIL ${job.label}: ${problem}`]);
      continue;
    }
    const result = await renderJob(job, args, io);
    if (!result.ok) {
      const [first, ...others] = problemLines(job.label, result);
      await writeLines(io.stderr, [`FAIL ${first}`, ...others]);
      continue;
    }
    await writeLines(io.stderr, result.warnings.map((w) => `warning: ${job.label}: ${w}`));
    const failed = await writeOutput(target, shown, result.data, args.force);
    if (failed) {
      await writeLines(io.stderr, [`FAIL ${job.label}: ${failed.errors[0]}`]);
      continue;
    }
    rendered++;
    await io.stdout.write(`ok   ${shown} (${result.width} x ${result.height} px)\n`);
  }
  const failedCount = jobs.length - rendered;
  await io.stdout.write(
    `Rendered ${rendered} of ${jobs.length} files${failedCount > 0 ? ` (${failedCount} failed)` : ""} into ${dirname(join(outDir, "x"))}\n`
  );
  return failedCount > 0 ? 1 : 0;
}

export async function renderCommand(args: RenderArgs, io: Io): Promise<number> {
  const resolved = await resolveJobs(args, io);
  if (!resolved.ok) {
    await io.stderr.write(`error: ${resolved.message}\n`);
    return resolved.code;
  }
  if (args.outDir === undefined && resolved.jobs.length !== 1) {
    await io.stderr.write(`error: -o takes exactly one preset but the inputs contain ${resolved.jobs.length}; use --out-dir to render several\n`);
    return 2;
  }
  return args.outDir === undefined ? renderSingle(args, resolved.jobs, io) : renderBatch(args, resolved.jobs, io);
}
