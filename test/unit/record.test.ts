import { window } from "./dom.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeDocument, type Locate } from "../../_extensions/ojs/src/engine/analyze.ts";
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
  const nb = buildNotebook(analyzeDocument(DOC, locate), units, "doc.qmd");
  assert.equal(nb.cells.length, 2);
  assert.deepEqual(nb.cells.map((c) => c.metadata.quarto.line), [3, 7]);
  assert.deepEqual(nb.cells.map((c) => c.metadata.quarto.language), ["ojs", "ojs"]);
  assert.equal(nb.cells[0].source.join(""), "const x = 1;");
  // Options stay in the source: core's presenter reads them.
  assert.match(nb.cells[1].source.join(""), /^\/\/\| echo: false\n/);
});

test("each output is the page markup, carrying key, mode and options", () => {
  const nb = buildNotebook(analyzeDocument(DOC, locate), units, "doc.qmd");
  const html = nb.cells[1].outputs[0].data["text/html"].join("");
  assert.match(html, /^<div class="ojs-cell" data-ojs-key="[^"]+" data-ojs-mode="js" data-ojs-echo="false" data-ojs-output="true">/);
  assert.match(html, /<div class="ojs-output"><\/div><script type="application\/json" class="ojs-def">/);
});

test("a scanner disagreement is an error, not a misaligned record", () => {
  assert.throws(() => buildNotebook(analyzeDocument(DOC, locate), [unit(3, "ojs"), unit(7, "ojs"), unit(11, "ojs")], "doc.qmd"), /scanners disagree/);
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

test("without the offer, a document with OJS cells fails clearly", () => {
  const ms = { value: DOC, map: () => undefined } as never;
  assert.throws(() => executeOjs(ms, "doc.qmd", {}), /didn't offer to present an execution record/);
});

test("without the offer, a document without OJS cells passes through", () => {
  const ms = { value: "# Title\n", map: () => undefined } as never;
  const result = executeOjs(ms, "doc.qmd", {}) as Record<string, any>;
  assert.equal(result.markdown, "# Title\n");
  assert.equal(result.notebook, undefined);
  assert.equal(result.htmlDependencies, undefined);
});

// ── the output markup ─────────────────────────────────────────────────────

/** The one output of a one-cell document. */
function onlyOutput(body: string): string {
  const doc = "```{ojs}\n" + body + "\n```\n";
  return buildNotebook(analyzeDocument(doc, locate), [unit(1, "ojs")], "doc.qmd").cells[0].outputs[0].data["text/html"].join("");
}
const payload = (html: string) => /<script type="application\/json" class="ojs-def">(.*)<\/script><\/div>$/s.exec(html)![1];

test("the payload is the compiled definition as JSON", () => {
  const def = JSON.parse(payload(onlyOutput("const y = x * 2;\ndisplay(y);")));
  assert.equal(def.mode, "js");
  assert.deepEqual(def.outputs, ["y"]);
  assert.deepEqual([...def.inputs].sort(), ["display", "x"]);
  assert.match(def.body, /display\(y\)/);
});

test("the payload can't close its <script> element early", () => {
  const script = payload(onlyOutput("display(html`</script><b>hi</b>`);"));
  assert.ok(!script.includes("</script"));
  assert.match(JSON.parse(script).body, /<\/script><b>hi<\/b>/);
});

test("line and paragraph separators are escaped in the payload", () => {
  const ls = String.fromCharCode(0x2028);
  const ps = String.fromCharCode(0x2029);
  const script = payload(onlyOutput(`const s = "a${ls}b${ps}c";`));
  assert.ok(!script.includes(ls) && !script.includes(ps));
  assert.ok(JSON.parse(script).body.includes(`a${ls}b${ps}c`));
});

test("a label is escaped as HTML in the key attribute", () => {
  const html = onlyOutput('//| label: say "hi" & <wave>\ndisplay(1);');
  assert.match(html, /data-ojs-key="label:say &quot;hi&quot; &amp; &lt;wave&gt;:0"/);
  const key = new window.DOMParser().parseFromString(html, "text/html").querySelector<HTMLElement>(".ojs-cell")!.dataset.ojsKey;
  assert.equal(key, 'label:say "hi" & <wave>:0');
});

test("a cell core assigned is still checked against what the engine found", () => {
  const ms = { value: DOC, map: () => undefined } as never;
  // Core claims a cell the engine cannot find: the scanners disagree, so no record.
  const owned = [unit(3, "ojs"), unit(7, "ojs"), unit(11, "ojs")];
  assert.throws(() => executeOjs(ms, "doc.qmd", { units: owned, presentedBy: "core" }), /scanners disagree/);
});

// ── cells core hides (output: false, include: false) ──────────────────────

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

test("recordInfo asks core to hide outputs instead of dropping them", () => {
  assert.equal(recordInfo().hidesOutputInsteadOfDropping, true);
});

test("a hidden cell keeps its own outputs, marked not to display", () => {
  const analysis = analyzeDocument(HIDDEN_DOC, locate);
  const [a, shown, b] = analysis.pieces.map((ps) => ps[0].key);
  const nb = buildNotebook(analysis, hiddenUnits, "doc.qmd");
  assert.deepEqual(nb.cells.map(keysOf), [[`${a}/false`], [`${shown}/true`], [`${b}/false`]]);
  assert.deepEqual(nb.cells.map((c) => c.metadata.quarto.output_anchors), [[1], [1], [1]]);
});

test("every expression of a hidden version 1 block keeps its output", () => {
  const doc = "```{ojs}\n//| output: false\na = 1\nb = a + 1\n```\n";
  const nb = buildNotebook(analyzeDocument(doc, locate, { version: 1 }), [unit(1, "ojs")], "doc.qmd");
  assert.deepEqual(nb.cells[0].outputs.length, 2);
  assert.ok(keysOf(nb.cells[0]).every((k) => k.endsWith("/false")));
});

test("the document's execute scope hides cells too, and a cell's own option wins", () => {
  const doc = "```{ojs}\nconst a = 1;\n```\n\n```{ojs}\n//| output: true\ndisplay(a);\n```\n";
  const analysis = analyzeDocument(doc, locate);
  const nb = buildNotebook(analysis, [unit(1, "ojs"), unit(5, "ojs")], "doc.qmd", { output: false });
  assert.deepEqual(nb.cells.map((c) => keysOf(c).map((k) => k.split("/")[1])), [["false"], ["true"]]);
});

test("with every cell hidden, each still keeps its outputs", () => {
  const doc = "```{ojs}\nconst a = 1;\n```\n";
  const nb = buildNotebook(analyzeDocument(doc, locate), [unit(1, "ojs")], "doc.qmd", { include: false });
  assert.deepEqual(keysOf(nb.cells[0]).map((k) => k.split("/")[1]), ["false"]);
});

test("execute reads the scope from the format", () => {
  const ms = { value: HIDDEN_DOC.replace("//| output: false\n", ""), map: () => undefined } as never;
  const options = { units: hiddenUnits, presentedBy: "core", format: { execute: { output: false } } };
  const result = executeOjs(ms, "doc.qmd", options) as Record<string, any>;
  const flags = result.notebook.cells.flatMap((c: any) => keysOf(c).map((k: string) => k.split("/")[1]));
  assert.deepEqual(flags, ["false", "false", "false"]);
});
