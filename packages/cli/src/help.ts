import type { CommandName } from "./args";
import { VERSION } from "./version";

const RENDER = `gcc-canvas render: render presets to PNG or SVG

Usage:
  gcc-canvas render <preset.json | dir | -> -o <out.png | out.svg> [options]
  gcc-canvas render --preset <name> -o <out.png | out.svg> [options]
  gcc-canvas render <files or dirs...> --out-dir <dir> [--format png|svg] [options]

Inputs:
  <file>            a preset file (.json)
  <dir>             every *.json directly inside the directory (not recursive)
  -                 read one preset from standard input
  --preset NAME     a shipped preset by name (see "gcc-canvas list presets"); may be repeated

Output (one of):
  -o, --output FILE   write one image; the format follows the extension (.png or .svg).
                      "-o -" writes to standard output and needs --format
  --out-dir DIR       write one image per input into DIR (created if needed), named after the input
  --format png|svg    format for --out-dir (default png), or for "-o -" and extension-less names

Options:
  --width N           image width in pixels, 1 to 100000 (default 1080); for SVG the nominal width
  --transparent       no background (PNG alpha 0 / SVG without a background rectangle)
  --seed N            use this noise seed (a whole number, -2147483648 to 2147483647) instead of the
                      preset's; the file is not changed;
                      write a negative seed as --seed=-5
  --force             overwrite existing output files (the default is to refuse)
  --max-cell-layers N allow up to N cells x layers (default 1500000, at most 1500000)
  -h, --help          show this help

Large images print a warning on standard error and are still made; images beyond the
limits (a side over 16384 px, about 134 megapixels, an SVG over 200 MB) are refused.
`;

const VALIDATE = `gcc-canvas validate: check a preset

Usage:
  gcc-canvas validate <preset.json | -> [--json]

Checks the file format (every problem with its field path) and compiles every formula
on a tiny grid, so syntax errors, unknown names and bad slider references are found.
Prints OK and a one-line summary on success. Exit code 0 if valid, 1 if not.

Options:
  --json     print { ok, file, name, grid, layers, sliders, errors } on standard output
  -h, --help show this help
`;

const LIST = `gcc-canvas list: show what presets and formulas can use

Usage:
  gcc-canvas list <topic> [--json]

Topics: presets, functions, variables, constants, properties, shapes

Options:
  --json     print an array of objects instead of a table
  -h, --help show this help
`;

const MAIN = `gcc-canvas ${VERSION}: render Generative Cell Canvas presets from the command line

Usage:
  gcc-canvas render <preset.json | dir | -> -o <out.png | out.svg> [options]
  gcc-canvas render --preset <name> -o <out.png | out.svg> [options]
  gcc-canvas render <files or dirs...> --out-dir <dir> [--format png|svg] [options]
  gcc-canvas validate <preset.json | -> [--json]
  gcc-canvas list <presets|functions|variables|constants|properties|shapes> [--json]
  gcc-canvas --help | --version

Run "gcc-canvas <command> --help" for the options of one command.

Exit codes:
  0  success
  1  the request failed (unreadable or invalid preset, limit exceeded, a file could not be written;
     for a batch, at least one file failed)
  2  usage error (unknown option, missing or conflicting arguments)

Standard output carries results (image bytes for "-o -", "wrote" lines, list and --json output);
standard error carries errors and warnings. "gcc" is installed as an alias of "gcc-canvas".
`;

export function helpText(command?: CommandName): string {
  if (command === "render") return RENDER;
  if (command === "validate") return VALIDATE;
  if (command === "list") return LIST;
  return MAIN;
}

/** The two lines printed after a usage error. */
export function usageHint(command?: CommandName): string {
  return command ? `Run 'gcc-canvas ${command} --help' for usage.\n` : "Run 'gcc-canvas --help' for usage.\n";
}
