# @gcc/cli: the `gcc-canvas` command

Render Generative Cell Canvas presets to PNG or SVG from a terminal, check them, and list what formulas can use. It runs on Node 22.12+ (Windows, macOS, Linux) and reproduces the web app's export pipeline headlessly: PNG through `@napi-rs/canvas` (Skia), SVG through `@gcc/core`'s writer.

The CLI is a thin shell (argument parsing, I/O, exit codes). The logic lives in the library package `@gcc/node` (see "Building on it").

## Install and run (inside this workspace)

```
pnpm install
pnpm --filter @gcc/cli build          # writes packages/cli/dist/cli.js (one bundled file, shebang line)
node packages/cli/dist/cli.js --help
pnpm gcc render --help                # root script; flags pass through to the CLI unchanged
```

`pnpm link --global` (from `packages/cli`) installs the commands `gcc-canvas` and `gcc`. This was not tried while building the tool (the bin shims are untested). `gcc` is only an alias: on a machine with GNU `gcc` (MinGW, MSYS2, WSL tooling) one hides the other depending on `PATH` order, so remove `gcc` from `bin` in `package.json` there and use `gcc-canvas`. Help text and messages always say `gcc-canvas`.

## Commands

### render

```
gcc-canvas render <preset.json | dir | -> -o <out.png | out.svg> [options]
gcc-canvas render --preset <slug> -o <out.png | out.svg> [options]
gcc-canvas render <files or dirs...> --out-dir <dir> [--format png|svg] [options]
```

Examples:

```
# a preset file; the format follows the extension (.png or .svg, any case)
gcc-canvas render my.json -o my.png
gcc-canvas render my.json -o my.svg

# size, transparency, seed (the preset file is never modified)
gcc-canvas render my.json -o big.png --width 2160
gcc-canvas render my.json -o cutout.png --transparent
gcc-canvas render my.json -o other.png --seed=-5      # a negative seed needs the = form

# a shipped preset by slug (or by its full name, case-insensitive)
gcc-canvas render --preset honeycomb-flat -o honeycomb.png
gcc-canvas render --preset "Noise field (with sliders)" -o noise.svg

# pipes: "-" reads a preset from stdin, "-o -" writes the image to stdout (needs --format)
cat my.json | gcc-canvas render - -o my.png
gcc-canvas render --preset noise-field -o - --format svg > noise.svg
gcc-canvas render my.json -o - --format png | other-tool

# batch: files, directories (every *.json directly inside, sorted, not recursive) and --preset, mixed
gcc-canvas render presets/ --out-dir dist --width 1080
gcc-canvas render a.json b.json --out-dir dist --format svg
gcc-canvas render --preset hexagon-rings --preset noise-field --out-dir dist
```

Batch output looks like this (exit code 1 because one file failed; the others are still rendered):

```
ok   dist\a.png (1080 x 1080 px)           (stdout)
FAIL presets/bad.json: not valid JSON: ... (stderr)
ok   dist\c.png (1080 x 1080 px)
Rendered 2 of 3 files (1 failed) into dist
```

Rules:

- Single mode: exactly one input and `-o FILE`. Batch mode: any number of inputs and `--out-dir DIR`. `-o` together with `--out-dir`, or `-o` with several inputs, is a usage error.
- Batch output names are the input file name without `.gcc.json` or `.json`, or the slug, plus `.png`/`.svg`. Two inputs that would write the same name (compared case-insensitively) are a usage error and nothing is rendered.
- `--format` is required for `-o -` and for an `-o` without a `.png`/`.svg` extension, and must agree with a known extension.
- Options: `--width N` (whole pixels, 1 to 100000, default 1080; for SVG the nominal width), `--transparent`, `--seed N` (a whole number from -2147483648 to 2147483647: the noise function uses a 32-bit integer, so other values would silently give the same image as another seed and are refused), `--force`, `--max-cell-layers N` (default 1,500,000, which is also the most the preset format allows).
- Output directories are created as needed. Nothing is created when rendering fails.
- A PNG is refused when stdout is a terminal.

Shipped preset slugs: `hexagon-rings`, `honeycomb-flat`, `honeycomb-pointy`, `noise-field` (`gcc-canvas list presets` shows them).

### validate

```
gcc-canvas validate <preset.json | -> [--json]
```

Checks the file format (every problem with its field path) and compiles every formula on a tiny grid (at most 2 x 2 cells of the same kind), so syntax errors, unknown variables and functions, bad slider references and `q`/`s` on a square grid are found. Run-time results such as non-finite values are not reported (`render` warns about those).

```
gcc-canvas validate my.json
cat my.json | gcc-canvas validate -
gcc-canvas validate my.json --json     # { ok, file, name, grid, layers, sliders, errors } on stdout, nothing on stderr
```

### list

```
gcc-canvas list <presets|functions|variables|constants|properties|shapes> [--json]
```

Plain aligned tables (`--json` prints an array of objects). The content comes from core's registries, so it matches the app.

```
gcc-canvas list functions
gcc-canvas list presets --json
```

## Exit codes

| code | meaning |
|---|---|
| 0 | success (also `--help` and `--version`) |
| 1 | the request was understood but failed: unreadable or invalid preset, formula errors, a limit, a render or write failure, an existing output without `--force`, or any file failed in a batch. `validate` exits 1 for an invalid preset |
| 2 | usage error: unknown command or option, missing or conflicting arguments, a bad number, an unknown preset slug (the message lists the valid ones), name collisions in a batch. No arguments at all is also 2 |

## stdout versus stderr

stdout carries the result: the image bytes for `-o -`, the `wrote ...` lines, batch `ok` lines and the summary, `validate` OK lines, `list` output and all `--json` output. stderr carries diagnostics: `error: ...`, `warning: ...`, batch `FAIL ...` lines and usage errors. With `-o -` nothing but the image goes to stdout. If the reader of a pipe closes it early (`... | head -c 60`), the tool stops writing quietly and exits with its normal code.

## Overwrite and `--force`

An existing output file is an error (exit 1, "already exists (use --force to overwrite)"), checked before rendering. In a batch it counts as a failure of that file and the others still render. `--force` allows overwriting; files are otherwise written with the exclusive-create flag, so a file that appears meanwhile is not replaced. `--force` has no other meaning: warnings never need confirming.

## Limits

- PNG: a side over 16,384 px or an area over about 134 megapixels is refused (exit 1). Above 4096 x 4096 a `warning:` goes to stderr and the image is still made. These are the web app's own limits and messages.
- SVG: above 22,500 cells or about 20 MB (estimated) a warning; an estimate over 200 MB is refused. Memory is not bounded by this check: an SVG needs roughly 20 times its size in RAM (a 121 MB SVG took 2.4 GB), see the design doc's Phase 5a findings.
- `--max-cell-layers N` bounds cells x layers, which is what the evaluation (all cells held in memory) costs. Default 1,500,000, which is also the most the preset format allows (see `docs/plans/2026-12-10-grid-limits-design.md`, 'Measurements'; the cap is set by browser memory, and a lower value only makes the CLI stricter). Measured (square grid, circle layer, 1080 px PNG): 10,000 cell-layers 0.7 s / 132 MB; 1,000,000 8.3 s / 608 MB. Startup is about 0.4 s. A 8192 px PNG (67 megapixels) takes about 2.6 s.
- Preset text over 5,000,000 characters (a file or standard input) is refused as too large to be a preset; a file over 20,000,000 bytes is refused without being read.
- `render` never overwrites one of its own input files, even with `--force` (exit 2), and says so when an output path is a directory.
- SVG size estimate: core's estimate is not width-aware beyond 8192 digits of coordinates, so for extreme widths the real file can differ from the estimate that the warning and the 200 MB refusal use.
- `validate` renders a 2 x 2 dry run with no cell-layer limit, so it can say OK for a preset that `render` refuses for `--max-cell-layers`; it does not check the PNG/SVG export-size limits either (those depend on the width).
- In a directory batch, two inputs with the same file stem (`a.json` and `a.gcc.json`) abort the whole batch before anything is rendered (exit 2).
- Output file names that are unusual (reserved Windows names such as `NUL` or `CON`, trailing dots or spaces, very long paths) are passed to the operating system as given and fail or behave as it does; they are not checked.

## Determinism

The same preset, width, transparency and seed give byte-identical SVG, and byte-identical PNG on the same machine and `@napi-rs/canvas` build. Skia's output can differ between platforms and versions, so PNG pixel hashes are not committed anywhere; the PNG tests check structure (size, colours at known pixels, alpha) instead.

## Windows notes

- Backslash paths, forward-slash paths and spaces (quoted) all work, from Git Bash, `cmd.exe` and PowerShell.
- Git Bash converts most arguments such as `/c/...` to Windows paths, but not all of them. An unconverted `/c/Users/...` reaches Node as `/c/Users/...`, which Node resolves to `C:\c\Users\...`, so the file lands in a stray directory without any error. Use Windows-style (`C:\Users\...`) or relative paths.
- A UTF-8 byte order mark at the start of a preset (added by some Windows editors) is ignored. A UTF-16 file (a PowerShell `>` redirect makes one) is detected and reported as such; save it as UTF-8.
- Negative numbers must be written `--seed=-5` (a separate `-5` looks like an option).

## Tests

`pnpm --filter @gcc/cli test` first builds `dist/cli.js` (Vitest global setup), so the real artifact is tested. Most tests call `run(argv, io)` in process with a fake `Io`; `cli.spawn.test.ts` spawns `node dist/cli.js` with real pipes and exit codes (shebang, bundling, stdin, binary stdout, EPIPE). Temp files go to the OS temp directory and are removed afterwards.

## Building on it: `@gcc/node`

`@gcc/node` (`packages/node`) is the library the CLI calls and the Phase 5b MCP server will reuse. It has no `process.exit`, no `console` and does not read `process.argv` or the standard streams. Every fallible function returns `{ ok: true, ... }` or `{ ok: false, kind: "invalid" | "io" | "limit" | "evaluate" | "encode", errors: string[] }` and does not throw for expected problems. Main exports: `loadPresetFile`, `parsePresetText`, `validatePresetText`, `renderPresetToPng`, `renderPresetToSvg`, `listShippedPresets`, `findShippedPreset`, `formulaReference`, `readPngHeader`. `@gcc/node/testing` holds test helpers only. The native canvas module is imported lazily inside `renderPresetToPng`, so everything else works without it.

Packaging note for Phase 5b: `@gcc/node` is a private workspace package whose `exports` point at raw `.ts` files (as does `@gcc/core`). It works inside the workspace (Vite bundles it, Vitest transforms it), but a Node program outside the workspace cannot import it without a bundler or a TypeScript loader. The 5b MCP server must bundle it (as the CLI does) or run under such a loader.

Repository note: `.npmrc` sets the public npm registry for this repo, so `pnpm-lock.yaml` was regenerated and its `tarball:` entries that pointed at the InterSystems Artifactory mirror are gone. The large lockfile diff on this branch is that change.
