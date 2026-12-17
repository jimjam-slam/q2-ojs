import { test } from "node:test";
import assert from "node:assert/strict";
import { splitCells } from "../../_extensions/ojs/src/shared/split.ts";
import { analyzeDocument, formatProblems, type Locate } from "../../_extensions/ojs/src/engine/transform.ts";
import { buildNotebook, type WireUnit } from "../../_extensions/ojs/src/engine/record.ts";

const locate: Locate = (offset) => ({ file: "doc.qmd", line: 1, column: offset });
const unit = (line: number): WireUnit => ({ kind: "cell", language: "ojs1", line, owned: true });

test("a block splits into one piece per top-level cell, with exact lines", () => {
  const pieces = splitCells("a = 1\n\nb = 2\n\na + b\n\nviewof n = Inputs.range([0, 5])\nn * 2\n");
  assert.deepEqual(
    pieces.map((p) => p.source),
    ["a = 1", "b = 2", "a + b", "viewof n = Inputs.range([0, 5])", "n * 2"],
  );
  assert.deepEqual(pieces.map((p) => [p.startLine, p.endLine]), [[0, 0], [2, 2], [4, 4], [6, 6], [7, 7]]);
});

test("a multi-line cell stays one piece", () => {
  const pieces = splitCells("{\n  const x = 1;\n  return x;\n}\nx2 = 2");
  assert.equal(pieces.length, 2);
  assert.deepEqual([pieces[0].startLine, pieces[0].endLine], [0, 3]);
});

test("a body the parser rejects comes back whole, so compiling reports it", () => {
  const pieces = splitCells("a = (");
  assert.deepEqual(pieces.map((p) => p.source), ["a = ("]);
});

const MULTI = "```{ojs1}\nx = 1\ny = x + 1\n```\n";

test("without split, a multi-cell block is one piece and fails to compile, as before", () => {
  const a = analyzeDocument(MULTI, locate);
  assert.equal(a.pieces[0].length, 1);
  assert.ok(a.problems.length > 0);
});

test("with split, each expression compiles on its own and gets its own key", () => {
  const a = analyzeDocument(MULTI, locate, { split: true });
  assert.equal(a.problems.length, 0);
  assert.equal(a.pieces[0].length, 2);
  assert.notEqual(a.pieces[0][0].key, a.pieces[0][1].key);
});

test("ojs2 is never split: its mode is one cell per block", () => {
  const a = analyzeDocument("```{ojs2}\nconst x = 1;\nconst y = 2;\n```\n", locate, { split: true });
  assert.equal(a.pieces[0].length, 1);
});

test("a name defined in two expressions of one block is reported once, with both lines", () => {
  const a = analyzeDocument("```{ojs1}\nx = 1\nx = 2\n```\n", locate, { split: true });
  assert.equal(a.problems.length, 1);
  assert.match(formatProblems(a.problems), /`x` is defined in more than one cell/);
  assert.equal(a.problems[0].locations.length, 2);
});

test("the notebook carries one output per expression, anchored after its own lines", () => {
  const doc = "```{ojs1}\n//| echo: true\na = 1\n\nb = 2\na + b\n```\n";
  const a = analyzeDocument(doc, locate, { split: true });
  const nb = buildNotebook(a, [unit(1)], "doc.qmd");
  const cell = nb.cells[0];
  assert.equal(cell.outputs.length, 3);
  // Body (options removed): "a = 1", "", "b = 2", "a + b". Outputs follow lines 1, 3, 4.
  assert.deepEqual(cell.metadata.quarto.output_anchors, [1, 3, 4]);
  assert.deepEqual(cell.metadata.quarto.expression_starts, [0, 2, 3]);
});

test("a bare ojs block is one cell, like ojs2: it is not split", () => {
  const a = analyzeDocument("```{ojs}\nconst x = 1;\nconst y = 2;\n```\n", locate, { split: true });
  assert.equal(a.pieces[0].length, 1);
  assert.equal(a.problems.length, 0);
});
