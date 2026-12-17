import { test } from "node:test";
import assert from "node:assert/strict";
import { bareVersion } from "../../_extensions/ojs/src/engine/version.ts";
import { analyzeDocument, type Locate } from "../../_extensions/ojs/src/engine/transform.ts";
import { resolveLanguage } from "../../_extensions/ojs/src/shared/compile.ts";
import { executeOjs } from "../../_extensions/ojs/src/ojs-engine.ts";

const locate: Locate = () => ({ file: "doc.qmd" });
const withVersion = (version: unknown) => ({ format: { metadata: { ojs: { version } } } });

test("bareVersion defaults to 2 when the document sets nothing", () => {
  assert.equal(bareVersion({}), 2);
  assert.equal(bareVersion({ format: { metadata: {} } }), 2);
  assert.equal(bareVersion({ format: { metadata: { ojs: {} } } }), 2);
});

test("bareVersion reads ojs: version as a number or a string", () => {
  assert.equal(bareVersion(withVersion(1)), 1);
  assert.equal(bareVersion(withVersion(2)), 2);
  assert.equal(bareVersion(withVersion("1")), 1);
});

test("bareVersion rejects any other value, naming the setting", () => {
  assert.throws(() => bareVersion(withVersion(3)), /ojs: version.*1 or 2/);
  assert.throws(() => bareVersion(withVersion("two")), /ojs: version.*1 or 2/);
});

test("resolveLanguage turns bare ojs into ojs1 or ojs2 and leaves the others alone", () => {
  assert.equal(resolveLanguage("ojs", 1), "ojs1");
  assert.equal(resolveLanguage("ojs", 2), "ojs2");
  assert.equal(resolveLanguage("ojs1", 2), "ojs1");
  assert.equal(resolveLanguage("ojs2", 1), "ojs2");
});

const BARE = "```{ojs}\nx = 1\ny = x + 1\n```\n";

test("a bare {ojs} block compiles as 2.0 by default, where two expressions are not allowed", () => {
  const a = analyzeDocument(BARE, locate, { split: true });
  assert.ok(a.problems.length > 0);
});

test("with version 1, a bare {ojs} block uses 1.0 syntax and splits per expression", () => {
  const a = analyzeDocument(BARE, locate, { split: true, version: 1 });
  assert.equal(a.problems.length, 0);
  assert.equal(a.pieces[0].length, 2);
  assert.deepEqual(a.languages, ["ojs1"]);
});

test("a {ojs2} fence is not a cell, so the version setting is the only way to pick a syntax", () => {
  const a = analyzeDocument("```{ojs2}\nconst x = 1;\n```\n", locate, { version: 1 });
  assert.equal(a.cells.length, 0);
});

test("the engine reads the version from the document metadata", () => {
  const ms = { value: BARE, map: () => undefined } as never;
  assert.throws(() => executeOjs(ms, "doc.qmd", { units: [{ kind: "cell", language: "ojs", line: 1, owned: true }], presentedBy: "core" }));
  const ok = executeOjs(ms, "doc.qmd", {
    units: [{ kind: "cell", language: "ojs", line: 1, owned: true }],
    presentedBy: "core",
    ...withVersion(1),
  }) as Record<string, any>;
  assert.equal(ok.notebook.cells.length, 1);
  assert.equal(ok.notebook.cells[0].metadata.quarto.expression_starts.length, 2);
});
