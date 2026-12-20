/**
 * Split a block into its cells, as Quarto 1 does: an OJS block holds any
 * number of top-level definitions and expressions, and each is a cell with
 * its own output. Quarto 1 uses `@observablehq/parser` 4.5.0's `parseModule`
 * for this, which is installed here as `parser-q1`; Notebook Kit's own
 * parser only reads one cell at a time.
 */

import * as parser from "parser-q1";

// Node loads the package's CommonJS build (no named exports); the bundler loads its ES module.
const parseModule: typeof parser.parseModule =
  parser.parseModule ?? (parser as unknown as { default: typeof parser }).default.parseModule;

export interface Piece {
  /** The piece's source, exactly as written. */
  source: string;
  /** 0-based line of the piece's first line within the block body. */
  startLine: number;
  /** 0-based line of the piece's last line within the block body. */
  endLine: number;
}

/**
 * The cells of `body`, in order. A body the parser rejects comes back whole,
 * so compiling it reports the error with its location, as before.
 */
export function splitCells(body: string): Piece[] {
  const whole = [pieceOf(body, 0, body.length)];
  let cells: { start: number; end: number }[];
  try {
    cells = parseModule(body).cells;
  } catch {
    return whole;
  }
  if (cells.length === 0) return whole;
  return cells.map((c) => pieceOf(body, c.start, c.end));
}

function pieceOf(body: string, start: number, end: number): Piece {
  const source = body.slice(start, end);
  const startLine = body.slice(0, start).split("\n").length - 1;
  return { source, startLine, endLine: startLine + source.split("\n").length - 1 };
}
