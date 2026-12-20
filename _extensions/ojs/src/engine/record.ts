/**
 * The execution record (q2 EXR/OPR): the engine returns a notebook with one
 * code cell per OJS cell, and q2's presenter builds the page (source box,
 * output slot, `echo` and `output` handling) from it.
 *
 * Each output is one `text/html` display: a `.ojs-cell` wrapper holding the
 * `.ojs-output` host and the compiled definition (`script.ojs-def`), which the
 * page runtime reconciles (design D3).
 */

import { booleanOption } from "../shared/cell.ts";
import { MODES } from "../shared/compile.ts";
import type { Analysis, CompiledPiece } from "./analyze.ts";
import { ownedCellUnits, type WireUnit } from "./units.ts";

export { ownedCellUnits, type WireUnit };

/** The engine's declared hash rule: what, besides the source, makes a record stale. */
export const OJS_HASH_DEFINITION = {
  id: "ojs",
  version: 1,
  granularity: "document" as const,
  // Display-only: the page runtime applies these, so they never force a re-run.
  presentationCellOptions: ["echo", "output", "include", "code-fold", "code-summary", "panel", "layout-ncol", "layout-nrow"],
  presentationExecuteKeys: ["echo", "output", "include", "code-fold", "code-summary", "record-sources"],
  documentKeys: [],
};

/** Whether core wants to present this run from a record (needs units and the offer). */
export function coreWillPresent(options: object): boolean {
  const o = options as { units?: unknown; presentedBy?: unknown };
  return Array.isArray(o.units) && o.presentedBy === "core";
}

function outputHtml(analysis: Analysis, i: number, piece: CompiledPiece, hidden = false): string {
  const { languages, parsed } = analysis;
  const mode = MODES[languages[i]];
  const attrs =
    `data-ojs-key="${htmlAttribute(piece.key)}" data-ojs-mode="${mode}" ` +
    `data-ojs-echo="${booleanOption(parsed[i].options, "echo", true)}" ` +
    `data-ojs-output="${!hidden && booleanOption(parsed[i].options, "output", true)}"`;
  const def = piece.compiled.ok ? jsonForScript(piece.compiled.definition) : "null";
  return (
    `<div class="ojs-cell" ${attrs}><div class="ojs-output"></div>` +
    `<script type="application/json" class="ojs-def">${def}</script></div>`
  );
}

/** Text safe inside a double-quoted HTML attribute (a key can carry a cell's label). */
export function htmlAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** JSON that's safe inside a <script> element. */
export function jsonForScript(value: unknown): string {
  // U+2028 and U+2029 end lines in older JavaScript parsers; escape them too.
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(LINE_SEPARATOR, "\\u2028")
    .replace(PARAGRAPH_SEPARATOR, "\\u2029");
}

const LINE_SEPARATOR = new RegExp(String.fromCharCode(0x2028), "g");
const PARAGRAPH_SEPARATOR = new RegExp(String.fromCharCode(0x2029), "g");

/** The document's `execute:` options, which a cell's own options override. */
export type ExecuteScope = Record<string, unknown>;

/** Read the `execute:` scope from the execute options (format first, then the metadata). */
export function executeScope(options: object): ExecuteScope {
  const format = (options as { format?: { execute?: unknown; metadata?: { execute?: unknown } } }).format;
  const scope = format?.execute ?? format?.metadata?.execute;
  return scope && typeof scope === "object" ? (scope as ExecuteScope) : {};
}

/**
 * Whether core's presenter will drop every output of cell `i`: `output: false`
 * or `include: false`, on the cell or in the document's `execute:` scope. Core
 * always enforces these, but an OJS cell's output is also where its
 * definition lives, and a hidden cell must still run (as in Quarto 1).
 */
function outputsDropped(analysis: Analysis, i: number, scope: ExecuteScope): boolean {
  const flag = (key: string) => {
    const own = analysis.parsed[i].options[key];
    if (typeof own === "boolean") return own;
    return typeof scope[key] === "boolean" ? (scope[key] as boolean) : true;
  };
  return !flag("output") || !flag("include");
}

/**
 * For each cell whose outputs core drops, the cell that carries its
 * definitions instead: the next cell whose outputs reach the page, else the
 * previous one. `undefined` when no cell's outputs reach the page.
 */
function carriers(dropped: readonly boolean[]): (number | undefined)[] {
  return dropped.map((d, i) => {
    if (!d) return i;
    for (let j = i + 1; j < dropped.length; j++) if (!dropped[j]) return j;
    for (let j = i - 1; j >= 0; j--) if (!dropped[j]) return j;
    return undefined;
  });
}

/** nbformat stores text as a list of lines, each but the last keeping its newline. */
function asLines(text: string): string[] {
  const parts = text.split("\n");
  return parts.map((line, i) => (i < parts.length - 1 ? `${line}\n` : line)).filter((l, i, a) => l !== "" || i < a.length - 1);
}

/**
 * The notebook: one code cell per OJS cell, matched to core's owned units by
 * position (`alignment: "positional"`). `file` is the source name core's map
 * knows; `line` is the unit's line as core sent it.
 */
export function buildNotebook(analysis: Analysis, units: readonly WireUnit[], file: string, scope: ExecuteScope = {}) {
  const owned = ownedCellUnits(units);
  if (owned.length !== analysis.cells.length) {
    throw new Error(
      `ojs: core sent ${owned.length} owned cells but the engine found ${analysis.cells.length}; ` +
        `the scanners disagree, so no record can be built`,
    );
  }
  // A cell whose outputs core drops still has to run, so its definitions ride on a
  // visible cell's outputs, marked not to display. Its own outputs are left empty.
  const dropped = analysis.cells.map((_, i) => outputsDropped(analysis, i, scope));
  const carrier = carriers(dropped);
  const cells = analysis.cells.map((cell, i) => {
    const pieces = analysis.pieces[i];
    // One output per top-level expression; each follows the lines of its own
    // expression, counted in the body without its `//|` option lines.
    const own = dropped[i] ? [] : pieces.map((piece) => ({ html: outputHtml(analysis, i, piece), anchor: piece.endLine + 1 }));
    // Carried definitions go after the cell's own outputs.
    const end = pieces[pieces.length - 1].endLine + 1;
    const carried = analysis.cells.flatMap((_, h) =>
      h !== i && carrier[h] === i ? analysis.pieces[h].map((piece) => ({ html: outputHtml(analysis, h, piece, true), anchor: end })) : [],
    );
    const outputs = [...own, ...carried];
    return {
      cell_type: "code",
      id: String(i + 1),
      execution_count: i + 1,
      metadata: {
        quarto: {
          unit: i + 1,
          language: cell.language,
          file,
          line: owned[i].line,
          output_anchors: outputs.map((o) => o.anchor),
          expression_starts: pieces.map((piece) => piece.startLine),
        },
      },
      source: asLines(cell.source),
      outputs: outputs.map((o) => ({
        output_type: "display_data",
        data: { "text/html": asLines(o.html) },
        metadata: {},
      })),
    };
  });
  return { nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { name: "ojs", display_name: "OJS", language: "javascript" } }, cells };
}

export function recordInfo() {
  return {
    version: 1,
    granularity: "unit" as const,
    // The output is already the page markup, not an engine-native value.
    outputKind: "rendered" as const,
    alignment: "positional" as const,
    hashDefinition: OJS_HASH_DEFINITION,
    presentedBy: "core" as const,
    // As in Quarto 1, each source expression is followed by its own output. Core reads this
    // as the engine's default; an author can still turn it off with `output-interleave: false`.
    interleavesOutput: true,
  };
}
