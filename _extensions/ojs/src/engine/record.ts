/**
 * The execution-record path (q2 EXR/OPR): instead of rewriting the markdown,
 * the engine returns a notebook with one code cell per OJS cell, and q2's
 * presenter builds the page (source box, output slot, `echo` and `output`
 * handling) from it.
 *
 * The cell's output is one `text/html` display: a `.ojs-cell` wrapper holding
 * the `.ojs-output` host and the compiled definition (`script.ojs-def`), the
 * same markup the page runtime already reconciles (design D3). Core owns the
 * source box, so the wrapper no longer carries `.ojs-source`.
 */

import { booleanOption } from "../shared/cell.ts";
import { MODES } from "../shared/compile.ts";
import { escapeAttribute, jsonForScript, type Analysis, type CompiledPiece } from "./transform.ts";

/** A unit as core sends it (`options.units`); only the fields used here. */
export interface WireUnit {
  id?: string;
  index?: number;
  kind: "cell" | "inline";
  language: string;
  line: number;
  owned: boolean;
}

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

/** The owned cell units, in document order: the ones the notebook must cover. */
export function ownedCellUnits(units: readonly WireUnit[]): WireUnit[] {
  return units.filter((u) => u.owned && u.kind === "cell");
}

function outputHtml(analysis: Analysis, i: number, piece: CompiledPiece): string {
  const { cells, parsed } = analysis;
  const mode = MODES[cells[i].language];
  const attrs =
    `data-ojs-key="${escapeAttribute(piece.key)}" data-ojs-mode="${mode}" ` +
    `data-ojs-echo="${booleanOption(parsed[i].options, "echo", true)}" ` +
    `data-ojs-output="${booleanOption(parsed[i].options, "output", true)}"`;
  const def = piece.compiled.ok ? jsonForScript(piece.compiled.definition) : "null";
  return (
    `<div class="ojs-cell" ${attrs}><div class="ojs-output"></div>` +
    `<script type="application/json" class="ojs-def">${def}</script></div>`
  );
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
export function buildNotebook(analysis: Analysis, units: readonly WireUnit[], file: string) {
  const owned = ownedCellUnits(units);
  if (owned.length !== analysis.cells.length) {
    throw new Error(
      `ojs: core sent ${owned.length} owned cells but the engine found ${analysis.cells.length}; ` +
        `the scanners disagree, so no record can be built`,
    );
  }
  const cells = analysis.cells.map((cell, i) => {
    const pieces = analysis.pieces[i];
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
          // One output per top-level expression; each follows the lines of its own
          // expression, counted in the body without its `//|` option lines.
          output_anchors: pieces.map((piece) => piece.endLine + 1),
          expression_starts: pieces.map((piece) => piece.startLine),
        },
      },
      source: asLines(cell.source),
      outputs: pieces.map((piece) => ({
        output_type: "display_data",
        data: { "text/html": asLines(outputHtml(analysis, i, piece)) },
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
