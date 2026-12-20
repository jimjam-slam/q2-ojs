import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeDocument, type Locate } from "../../_extensions/ojs/src/engine/transform.ts";
import { buildNotebook, coreWillPresent, ownedCellUnits, recordInfo, type WireUnit } from "../../_extensions/ojs/src/engine/record.ts";
import { executeOjs } from "../../_extensions/ojs/src/ojs-engine.ts";

const locate: Locate = () => ({ file: "doc.qmd" });
const DOC = "Prose.\n\n```{ojs}\nconst x = 1;\n```\n\n```{ojs}\n//| echo: false\ndisplay(x)\n```\n";
const unit = (line: number, language: string, owned = true): WireUnit => ({ kind: "cell", language, line, owned });
const units = [unit(3, "ojs"), unit(7, "ojs"), unit(11, "python", false)];

test("coreWillPresent needs both the units and the offer", () => {
  assert.equal(coreWillPresent({ units: [], presentedBy: "core" }), true);
  assert.equal(coreWillPresent({ units: [] }), false);
  assert.equal(coreWillPresent({ presentedBy: "core" }), false);
  assert.equal(coreWillPresent({}), false);
});

test("ownedCellUnits keeps owned cells only", () => {
  assert.deepEqual(ownedCellUnits(units).map((u) => u.language), ["ojs", "ojs"]);
});

test("the notebook has one code cell per OJS cell, positioned by core's lines", () => {
  const nb = buildNotebook(analyzeDocument(DOC, locate, { split: true }), units, "doc.qmd");
  assert.equal(nb.cells.length, 2);
  assert.deepEqual(nb.cells.map((c) => c.metadata.quarto.line), [3, 7]);
  assert.deepEqual(nb.cells.map((c) => c.metadata.quarto.language), ["ojs", "ojs"]);
  assert.equal(nb.cells[0].source.join(""), "const x = 1;");
  // Options stay in the source: core's presenter reads them.
  assert.match(nb.cells[1].source.join(""), /^\/\/\| echo: false\n/);
});

test("each output is the page markup, carrying key, mode and options", () => {
  const nb = buildNotebook(analyzeDocument(DOC, locate, { split: true }), units, "doc.qmd");
  const html = nb.cells[1].outputs[0].data["text/html"].join("");
  assert.match(html, /^<div class="ojs-cell" data-ojs-key="[^"]+" data-ojs-mode="js" data-ojs-echo="false" data-ojs-output="true">/);
  assert.match(html, /<div class="ojs-output"><\/div><script type="application\/json" class="ojs-def">/);
});

test("a scanner disagreement is an error, not a misaligned record", () => {
  assert.throws(() => buildNotebook(analyzeDocument(DOC, locate, { split: true }), [unit(3, "ojs"), unit(7, "ojs"), unit(11, "ojs")], "doc.qmd"), /scanners disagree/);
});

test("recordInfo acknowledges core's offer", () => {
  assert.equal(recordInfo().presentedBy, "core");
  assert.equal(recordInfo().alignment, "positional");
  assert.equal(recordInfo().interleavesOutput, true);
});

test("with the offer, execute returns the notebook and the source markdown", () => {
  const ms = { value: DOC, map: () => undefined } as never;
  const result = executeOjs(ms, "doc.qmd", { units, presentedBy: "core" }) as Record<string, any>;
  assert.equal(result.markdown, DOC);
  assert.equal(result.notebook.cells.length, 2);
  assert.equal(result.recordInfo.presentedBy, "core");
  assert.equal(result.htmlDependencies.length, 1);
});

test("without the offer, execute rewrites the markdown as before", () => {
  const ms = { value: DOC, map: () => undefined } as never;
  const result = executeOjs(ms, "doc.qmd", {}) as Record<string, any>;
  assert.match(result.markdown, /::: \{\.ojs-cell /);
  assert.equal(result.notebook, undefined);
});

test("a cell core assigned is still checked against what the engine found", () => {
  const ms = { value: DOC, map: () => undefined } as never;
  // Core claims a cell the engine cannot find: the scanners disagree, so no record.
  const owned = [unit(3, "ojs"), unit(7, "ojs"), unit(11, "ojs")];
  assert.throws(() => executeOjs(ms, "doc.qmd", { units: owned, presentedBy: "core" }), /scanners disagree/);
});

// ── cells whose outputs core drops (output: false, include: false) ────────

const keysOf = (cell: { outputs: { data: { "text/html": string[] } }[] }) =>
  cell.outputs.map((o) => {
    const html = o.data["text/html"].join("");
    return `${/data-ojs-key="([^"]+)"/.exec(html)![1]}/${/data-ojs-output="(\w+)"/.exec(html)![1]}`;
  });

const HIDDEN_DOC = [
  "```{ojs}\n//| output: false\nconst a = 1;\n```",
  "```{ojs}\ndisplay(a);\n```",
  "```{ojs}\n//| include: false\nconst b = 2;\n```",
].join("\n\n");
const hiddenUnits = [unit(1, "ojs"), unit(6, "ojs"), unit(10, "ojs")];

test("a cell core hides gets no outputs; a visible cell carries its definitions, not displayed", () => {
  const analysis = analyzeDocument(HIDDEN_DOC, locate);
  const [a, , b] = analysis.pieces.map((ps) => ps[0].key);
  const nb = buildNotebook(analysis, hiddenUnits, "doc.qmd");
  assert.deepEqual(nb.cells[0].outputs, []);
  assert.deepEqual(nb.cells[2].outputs, []);
  // The next visible cell carries `a`; `b` has none after it, so the previous one does.
  const own = analysis.pieces[1][0].key;
  assert.deepEqual(keysOf(nb.cells[1]), [`${own}/true`, `${a}/false`, `${b}/false`]);
  // Carried outputs sit after the carrier's own, and every output has an anchor.
  assert.deepEqual(nb.cells[1].metadata.quarto.output_anchors, [1, 1, 1]);
});

test("the document's execute scope hides cells too, and a cell's own option wins", () => {
  const doc = "```{ojs}\nconst a = 1;\n```\n\n```{ojs}\n//| output: true\ndisplay(a);\n```\n";
  const analysis = analyzeDocument(doc, locate);
  const nb = buildNotebook(analysis, [unit(1, "ojs"), unit(5, "ojs")], "doc.qmd", { output: false });
  assert.deepEqual(nb.cells[0].outputs, []);
  assert.equal(nb.cells[1].outputs.length, 2);
});

test("with no visible cell, hidden cells have nowhere to go", () => {
  const doc = "```{ojs}\nconst a = 1;\n```\n";
  const nb = buildNotebook(analyzeDocument(doc, locate), [unit(1, "ojs")], "doc.qmd", { include: false });
  assert.deepEqual(nb.cells[0].outputs, []);
});

test("execute reads the scope from the format", () => {
  const ms = { value: HIDDEN_DOC.replace("//| output: false\n", ""), map: () => undefined } as never;
  const options = { units: hiddenUnits, presentedBy: "core", format: { execute: { output: false } } };
  const result = executeOjs(ms, "doc.qmd", options) as Record<string, any>;
  assert.ok(result.notebook.cells.every((c: { outputs: unknown[] }) => c.outputs.length === 0));
});
