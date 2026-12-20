import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeDocument, formatProblems, type Locate } from "../../_extensions/ojs/src/engine/analyze.ts";
import { parseCell } from "../../_extensions/ojs/src/shared/cell.ts";
import { cellKeys } from "../../_extensions/ojs/src/shared/keys.ts";

/** Stand-in for q2's source map: the input text is the source file. */
function locatorFor(text: string, file = "doc.qmd"): Locate {
  return (offset) => {
    const before = text.slice(0, offset);
    const line = before.split("\n").length;
    return { file, line, column: offset - (before.lastIndexOf("\n") + 1) + 1 };
  };
}

const run = (md: string, version?: 1 | 2) => analyzeDocument(md, locatorFor(md), { version });

test("a document without OJS cells has nothing to analyze", () => {
  assert.deepEqual(run("# Just text\n\n```{r}\n1\n```\n"), { cells: [], languages: [], parsed: [], pieces: [], problems: [] });
});

test("each cell's key comes from its body and options, in document order", () => {
  const md = "```{ojs}\nconst x = 1;\n```\n\n```{ojs}\n//| echo: false\nconst y = x;\n```\n";
  const keys = cellKeys(["const x = 1;", "//| echo: false\nconst y = x;"].map(parseCell));
  assert.deepEqual(run(md).pieces.map((ps) => ps[0].key), keys);
});

test("version 1 compiles a bare {ojs} cell in Observable 1.0 mode", () => {
  const [[piece]] = run("```{ojs}\nx = 1\n```\n", 1).pieces;
  assert.ok(piece.compiled.ok && piece.compiled.definition.mode === "ojs");
});

// ── compile errors (3.3) ──────────────────────────────────────────────────

test("a syntax error is located in the source file (spec: doc.qmd:13:7)", () => {
  // The cell's first content line is line 12; the error is on its 2nd line, column 7.
  const md = "\n".repeat(10) + "```{ojs}\nconst x = 1;\nconst = ;\n```\n";
  const { problems } = run(md);
  assert.equal(problems.length, 1);
  assert.deepEqual(problems[0].locations, [{ file: "doc.qmd", line: 13, column: 7 }]);
  assert.equal(problems[0].message, "ojs cell: Unexpected token");
});

test("columns don't depend on q2's off-by-one source map inside code blocks", () => {
  const md = "Intro.\n\n```{ojs}\nconst x = 1;\nconst = ;\n```\n";
  const exact = locatorFor(md);
  // q2's map lands one character later than the true position (design S12).
  const shifted: Locate = (offset) => exact(offset + 1);
  assert.deepEqual(analyzeDocument(md, shifted).problems[0].locations, [{ file: "doc.qmd", line: 5, column: 7 }]);
});

test("error lines account for option lines and indentation", () => {
  const md = "- item\n\n    ```{ojs}\n    //| echo: false\n    const = ;\n    ```\n";
  const [problem] = run(md).problems;
  assert.deepEqual(problem.locations, [{ file: "doc.qmd", line: 5, column: 11 }]);
});

test("several broken cells are all reported", () => {
  const md = "```{ojs}\nconst = ;\n```\n\n```{ojs}\nconst = ;\n```\n";
  const { problems } = run(md);
  assert.equal(problems.length, 2);
  assert.deepEqual(problems.map((p) => p.locations[0].line), [2, 6]);
});

// ── duplicate definitions (3.3b) ──────────────────────────────────────────

test("the same name in two cells", () => {
  const md = "```{ojs}\nconst x = 1;\n```\n\n```{ojs}\nconst x = 2;\n```\n";
  const { problems } = run(md);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].message, "`x` is defined in more than one cell");
  assert.deepEqual(problems[0].locations, [{ file: "doc.qmd", line: 2 }, { file: "doc.qmd", line: 6 }]);
});

test("viewof x clashes with x = 5", () => {
  const md = "```{ojs}\nviewof x = Inputs.range([0, 1])\n```\n\n```{ojs}\nx = 5\n```\n";
  const messages = run(md, 1).problems.map((p) => p.message);
  assert.deepEqual(messages, ["`x` is defined in more than one cell"]);
});

test("two viewof x cells are reported once, as x", () => {
  const md = "```{ojs}\nviewof x = Inputs.range([0, 1])\n```\n\n```{ojs}\nviewof x = Inputs.range([0, 2])\n```\n";
  assert.deepEqual(run(md, 1).problems.map((p) => p.message), ["`x` is defined in more than one cell"]);
});

test("duplicates and syntax errors are reported together", () => {
  const md = "```{ojs}\nconst x = 1;\n```\n\n```{ojs}\nconst x = 2;\n```\n\n```{ojs}\nconst = ;\n```\n";
  const { problems } = run(md);
  assert.equal(problems.length, 2);
  const text = formatProblems(problems);
  assert.match(text, /^2 problems in OJS cells:/);
  assert.match(text, /doc\.qmd:10:7: ojs cell: Unexpected token/);
  assert.match(text, /`x` is defined in more than one cell \(doc\.qmd:2, doc\.qmd:6\)/);
});

test("unresolved names don't cause problems", () => {
  assert.deepEqual(run("```{ojs}\ndisplay(cars);\n```\n").problems, []);
});

test("a name defined once and used elsewhere is fine", () => {
  assert.deepEqual(run("```{ojs}\nconst x = 1;\n```\n\n```{ojs}\ndisplay(x);\n```\n").problems, []);
});
