/**
 * Core's execution units, and which of the engine's scanned cells they cover.
 *
 * The extension's scanner finds every `{ojs}`, `{ojs1}` and `{ojs2}` cell, but core hands the
 * engine only the cells it assigned to it. A q2 that still handles `ojs` itself assigns no
 * bare `{ojs}` cell, so the engine must leave those alone.
 */

/** A unit as core sends it (`options.units`); only the fields used here. */
export interface WireUnit {
  id?: string;
  index?: number;
  kind: "cell" | "inline";
  language: string;
  line: number;
  owned: boolean;
}

/** The owned cell units, in document order: the ones the notebook must cover. */
export function ownedCellUnits(units: readonly WireUnit[]): WireUnit[] {
  return units.filter((u) => u.owned && u.kind === "cell");
}

/**
 * The scanned cells that core assigned to this engine, in order. Each owned unit takes the next
 * cell of its language; a cell no unit takes is not ours. Units left over mean the scanners
 * disagree, which the caller reports by comparing counts.
 */
export function ownedCells<T extends { language: string }>(cells: readonly T[], units: readonly WireUnit[]): T[] {
  const owned = ownedCellUnits(units);
  const kept: T[] = [];
  let next = 0;
  for (const cell of cells) {
    if (next < owned.length && owned[next].language === cell.language) {
      kept.push(cell);
      next++;
    }
  }
  return kept;
}
