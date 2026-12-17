import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeDocument, type Locate } from "../../_extensions/ojs/src/engine/transform.ts";
import { buildNotebook, coreWillPresent, ownedCellUnits, recordInfo, type WireUnit } from "../../_extensions/ojs/src/engine/record.ts";
import { executeOjs } from "../../_extensions/ojs/src/ojs-engine.ts";

const locate: Locate = () => ({ file: "doc.qmd" });
const DOC = "Prose.\n\n```{ojs1}\nx = 1\n```\n\n```{ojs2}\n//| echo: false\ndisplay(x)\n```\n";
const unit = (line: number, language: string, owned = true): WireUnit => ({ kind: "cell", language, line, owned });
const units = [unit(3, "ojs1"), unit(7, "ojs2"), unit(11, "python", false)];

test("coreWillPresent needs both the units and the offer", () => {
  assert.equal(coreWillPresent({ units: [], presentedBy: "core" }), true);
  assert.equal(coreWillPresent({ units: [] }), false);
  assert.equal(coreWillPresent({ presentedBy: "core" }), false);
  assert.equal(coreWillPresent({}), false);
});

test("ownedCellUnits keeps owned cells only", () => {
  assert.deepEqual(ownedCellUnits(units).map((u) => u.language), ["ojs1", "ojs2"]);
});

test("the notebook has one code cell per OJS cell, positioned by core's lines", () => {
  const nb = buildNotebook(analyzeDocument(DOC, locate, { split: true }), units, "doc.qmd");
  assert.equal(nb.cells.length, 2);
  assert.deepEqual(nb.cells.map((c) => c.metadata.quarto.line), [3, 7]);
  assert.deepEqual(nb.cells.map((c) => c.metadata.quarto.language), ["ojs1", "ojs2"]);
  assert.equal(nb.cells[0].source.join(""), "x = 1");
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
  assert.throws(() => buildNotebook(analyzeDocument(DOC, locate, { split: true }), [unit(3, "ojs1")], "doc.qmd"), /scanners disagree/);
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

const MIXED = "```{ojs}\nconst z = 1;\n```\n\n```{ojs1}\nx = 1\n```\n\n```{ojs2}\nconst y = 2;\n```\n";

test("a cell core did not assign (a q2 that still handles ojs) is left alone", () => {
  // Core owns two cells: `ojs1` and `ojs2`. The bare `{ojs}` cell is not ours.
  const owned = [unit(5, "ojs1"), unit(9, "ojs2")];
  const ms = { value: MIXED, map: () => undefined } as never;
  const result = executeOjs(ms, "doc.qmd", { units: owned, presentedBy: "core" }) as Record<string, any>;
  assert.deepEqual(result.notebook.cells.map((c: any) => c.metadata.quarto.language), ["ojs1", "ojs2"]);
});

test("an error in a cell core did not assign does not fail the render", () => {
  const doc = "```{ojs}\nconst = ;\n```\n\n```{ojs2}\nconst y = 2;\n```\n";
  const ms = { value: doc, map: () => undefined } as never;
  const result = executeOjs(ms, "doc.qmd", { units: [unit(5, "ojs2")], presentedBy: "core" }) as Record<string, any>;
  assert.equal(result.notebook.cells.length, 1);
});

test("a cell core assigned is still checked against what the engine found", () => {
  const ms = { value: MIXED, map: () => undefined } as never;
  // Core claims a cell the engine cannot find: the scanners disagree, so no record.
  const owned = [unit(5, "ojs1"), unit(9, "ojs2"), unit(13, "ojs2")];
  assert.throws(() => executeOjs(ms, "doc.qmd", { units: owned, presentedBy: "core" }), /scanners disagree/);
});
