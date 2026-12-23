# End-to-end verification

What was checked by hand, how, and what was observed. Unit tests (`npm test`,
143 passing, 1 skipped) cover the logic; these notes cover real renders and
real browsers.

Most sections were first checked with q2 `0.36.0-nightly.20261024`, when the
engine rewrote the document's markdown. The engine now returns an execution
record instead (see the last section). The renders and error messages were
rechecked with `2.0.55-nightly.20261220`; the in-browser observations for the
examples, the live-preview table and the preview error cases were not.

## Setup

- q2 nightly `2.0.56-nightly.20261223` (earlier, `2.0.55-nightly.20261220` and `0.36.0-nightly.20261024`, built from `ab976ef21`) and Node 24.22.1 in `.tools/`.
- Notebook Kit 2.8.0, d3-require 1.3.0, esbuild 0.28.2, jsdom 26.1.0 (pinned in `package.json`).
- R 4.5.2 with knitr 1.51 and rmarkdown 2.31.
- Python 3.15.2 with ipykernel 7.4.0 and jupyter_client 8.10.0, in a virtualenv (`.tools/jupyter-venv`, its `bin/` first on `PATH` so q2 finds the kernel). No Julia. The preview error cases below predate it.
- Environment for every command below:

  ```bash
  export PATH="$PWD/.tools/node/bin:$PWD/.tools/q2:$PATH" QUARTO_NODE="$PWD/.tools/node/bin/node"
  npm run build   # builds the engine, runtime and preview component; installs into examples/ and test/e2e/
  ```

- Browser checks used the Claude desktop app's built-in browser (Chromium). Rendered pages were served with esbuild's static server (`.claude/launch.json`); `q2 preview` with `.tools/q2-preview.sh`.
- Observable's runtime schedules work with `requestAnimationFrame`, so a page in a hidden browser pane looks stuck. Every check below was done with the page visible.

## Render: compile errors fail the render

```bash
q2 render test/e2e/syntax-errors.qmd
```
```
Error: Execution failed in ojs: 2 problems in OJS cells:
  …/test/e2e/syntax-errors.qmd:10:7: ojs cell: Unexpected token
  …/test/e2e/syntax-errors.qmd:15:7: ojs cell: Unexpected token
```
Both locations match the source (the first counts its `//| echo: false` line). An earlier build reported columns one too high, which is how q2's off-by-one source map inside code blocks was found (design S12).

```bash
q2 render test/e2e/duplicates.qmd
```
```
Error: Execution failed in ojs: 1 problem in OJS cells:
  `x` is defined in more than one cell (…/duplicates.qmd:6, …/duplicates.qmd:10)
```
Line 6 is `const x = 1;`, line 10 is `viewof x = …`: `viewof x` counts as defining `x`.

## Render: markup and runtime

```bash
q2 render test/e2e/markup.qmd
```
The HTML has three `.ojs-cell` Divs with `data-ojs-key`, `data-ojs-mode`, `data-ojs-echo` and `data-ojs-output` (one key is `label:summary:0`, from `//| label`), three `script.ojs-def` payloads that parse back into the compiled cells (`viewof$n` with `autoview: true`), and one `<script src="markup_files/libs/ojs-runtime/ojs-runtime.js">` and stylesheet. In the browser: the slider showed 4 and the `echo: false` cell showed 8 with no source; typing 7 into the slider's field updated the cell to 14; the `output: false` cell showed nothing.

## Render: examples

```bash
q2 render examples/version1.qmd
q2 render examples/version2.qmd
q2 render examples/knitr-ojs-define.qmd
```

**`version1.qmd`** (Observable 1.0 syntax). The `viewof radius` slider drives `area = 1257` and an SVG circle; `mutable clicks` with a button: two clicks gave "The button has been clicked 2 times."; `require("d3-array@3")` loaded (the shim), `sum` gave 10; `import {chart} from "@d3/bar-chart"` drew the notebook's chart, 26 bars, 782 px wide. That last cell first failed with `Failed to execute 'observe' on 'ResizeObserver'`: Notebook Kit looks up the element `width` measures when its module loads, which on a rendered page is before `<main>` or `<body>` exist. The runtime now overrides `width` to look it up on first use.

**`version2.qmd`** (Observable JavaScript). "Mean: 17.8°"; a `view(Inputs.range(…))` threshold; "3 of 6 days at or above 18°"; a Plot bar chart (6 bars, threshold rule); `import {median} from "npm:d3-array"` gave "Median: 18°". Setting the threshold to 22 gave "1 of 6 days at or above 22°" and exactly one highlighted bar.

**`knitr-ojs-define.qmd`** (R → OJS, `engine: [knitr, ojs]`). R's data frame arrived column-oriented (`Object {mpg: Array(3), cyl: Array(3), …}`); `transpose(cars)` gave three rows; "First row: 21 mpg, 6 cylinders".

**Website** (`.tools/site-test`, `output-dir: _site`, one page in a subfolder): one runtime copy in `_site/site_libs/libs/ojs-runtime/`, linked as `../site_libs/…` from the nested page; a page without OJS doesn't load it; nothing left in the source tree.

## Live preview (`q2 preview`)

`examples/preview.qmd` (mermaid, a `viewof` slider, an `echo: false` cell, a dependent cell; `render-components: [\_extensions/ojs/dist/ojs-preview.tsx]`). Each check confirmed the same iframe (a marker on its window survived) and, where noted, the same slider `<input>` element.

| Action | Observed |
|---|---|
| Open the page | Mermaid drew; slider 4; hidden-source cell 8; "n squared is 16" |
| Slider to 7 | 14; "n squared is 49" |
| Edit prose above the cells | Same slider element, still 7; same cell keys |
| Insert a paragraph above the cells | Same slider element, still 7 (failed before the registry fix: design S14) |
| Change `n * n` to `n * n * n` | "n cubed is 343", without re-executing; slider untouched |
| Type a syntax error | Badge "SyntaxError: Unexpected token (line 3, column 16)" over the last good output, 14 |
| Add a second `const doubled` | Both cells marked "`doubled` is defined in more than one cell", both kept their output |
| Remove it | Both badges cleared |
| Re-execute | Banner cleared, slider kept its value |

`examples/knitr-ojs-define.qmd` in live preview: "First row: 21 mpg, 6 cylinders". The `ojs_define` payload reaches the preview through the capture's header includes. With the markdown route, the preview never showed the engine's form of a cell, even after Re-execute: every host registered in the raw form. With execution records it does (see below).

## Errors that reach the engine during preview (task 6.3b)

| Case | Observed |
|---|---|
| Live preview, typing a syntax error | Handled in the browser: badge over the last good output (above) |
| Live preview, single-engine page with an OJS syntax error | Source shown, a Warning badge; details: "[Q-PREVIEW-CAP-1] Engine capture failed … Execution failed in ojs: 1 problem in OJS cells: …/ojs-error-only.qmd:8:7: ojs cell: Unexpected token" |
| Live preview, single-engine page with an R error (`stop()`) | Source shown, a Warning badge; no crash |
| Live preview, `engine: [knitr, ojs]` page, syntax error in an OJS cell, then Re-execute | **The preview app crashed** to a blank page: "Minified React error #31 … object with keys {val}" in q2's preview UI (`meta-*.js`), not in this extension's code |
| Live preview, the same page with an R error instead (OJS fine) | **Same crash** on load |
| `q2 preview --static`, the same page with an OJS syntax error, on open | The render failed with "…/knitr-ojs-define.qmd:22:40: ojs cell: Unexpected token" **in the terminal only**; the browser showed the unexecuted page (all cells as source, R's output lost) with no error indication |

So the crash appears only when a multi-engine document's capture fails, whichever engine fails; each engine failing alone is handled. Without Jupyter, `[knitr, jupyter]` wasn't tried, so "any multi-engine document" is a likely but untested generalization. The rule that compile errors fail the render stays: the problems are in q2's handling of a failed multi-engine capture and its static-mode fallback, and softening our engine via `isInteractiveSession` would only hide them.

## Execution records (q2 `2.0.55-nightly.20261220`)

q2 presents the engine's record on every route checked: `q2 render`, `q2 preview`, `q2 preview --static` (10 `.ojs-cell` outputs inside q2's `cell-output-display`, no engine markup of its own) and Quarto Hub (`q2 preview --ui editor`).

| Check | Observed |
|---|---|
| A version 1 block with three expressions, rendered | Three outputs, each after its own expression: the slider, `doubled = 6`, `7` |
| `//| echo: false` and `//| output: false` cells, rendered | The `echo: false` cell showed `hidden = 30` with no source; the `output: false` cell showed nothing, and a cell using its value showed "quiet=300", then 500 after moving the slider |
| `examples/version2.qmd`, "Hidden cells": an `output: false` cell and an `include: false` cell, used by a third | The `output: false` cell showed its source only; the `include: false` cell showed nothing at all; the third showed "Range: 12° to 23°" |
| `execute: output: false` in front matter, one cell with `//| output: true` | Only the second cell showed. (Then, the first cell's code rode on the second cell's outputs; see the hidden-cells section for how it works now) |
| Live preview, current cells | Every cell ran from the engine's output; the slider updated dependent cells. q2 doesn't make these cells editable in place |
| Quarto Hub, edit mode, a slider in a cell added since the last run | Dragging it updated its dependent cell without opening q2's editor; clicking the cell's source opened it |
| Live preview, `manual`, edit a version 1 cell `hidden = x * 10` → `x * 11` | Stayed a raw fence, compiled as version 1: `hidden = 33` (before: a version 2 `SyntaxError`) |
| Live preview, `manual`, edit a three-expression version 1 block into four | Split into four cells in the browser (slider, `doubled = 14`, `12`, `squared = 49`); the slider kept its value, 7 |
| Live preview, `preview.engine: auto`, save an edit | The engine re-ran about 3.7 s after the save; the block came back from the record, split; the slider kept its value |
| Quarto Hub, `--ui editor --allow-edit`, `auto`, type an edit | The engine re-ran about 1.3 s after typing paused |
| Quarto Hub, `--ui editor` without `--allow-edit` | No re-run: edits stay in the browser, so edited cells stay raw |
| `render-components:` in `_quarto.yml` instead of front matter | Ignored by live preview: the page showed the engine's static outputs, inert |
| `ojs_define` without `engine: [knitr, ojs]` | Still fails: `could not find function "ojs_define"` |

## Python and `ojs_define` (q2 `2.0.55-nightly.20261220`)

| Check | Observed |
|---|---|
| Python and OJS cells, no `engine:` line, `[jupyter, ojs]` and `[ojs, jupyter]` | All three rendered with Python's output and the OJS cell |
| `ojs_define(numbers = [1, 2, 3])` in a Python cell | The render failed: `NameError: name 'ojs_define' is not defined` |
| A Python cell defining `ojs_define` that displays `<script type="ojs-define">` (the README's stand-in), no `engine:` line | The payload landed in the cell's output; in the browser `transpose(temperatures)` gave three rows, and a string containing `</script>` came through intact; the payload's output took no space |
| The stand-in in a `.qmd` under `_extensions/ojs/`, pulled in with `{{< include >}}` | Worked the same, and the hidden setup cell's source wasn't on the page |
| The engine returning markdown with an extra Python cell | Ignored: q2 builds the page from the record and the original source, so an engine can't add cells |
| R: what knitr's input holds | With no `engine:` line, q2 has already laid out the OJS cell (```` ```{.ojs .cell-code} ```` and the engine's output), so q2's `needs_ojs` regex for ```` ```{ojs ```` finds nothing and `ojs_define` isn't defined; with `engine: [knitr, ojs]` knitr sees the original fence |

## Hidden cells kept by q2 (q2 `2.0.56-nightly.20261223`)

The engine declares `hidesOutputInsteadOfDropping` ([quarto-dev/q2#1676](https://github.com/quarto-dev/q2/pull/1676)), so q2 keeps the outputs of `output: false` and `include: false` cells inside `div.hidden` instead of dropping them. Each hidden cell's outputs are marked `data-ojs-output="false"`, so the runtime runs the cell without rendering its values. This replaces the earlier workaround, which attached hidden cells' code to a visible neighbour.

| Check | Observed |
|---|---|
| `test/e2e/hidden.qmd`: `execute: include: false`, one cell also `output: false`, the last cell `include: true` and `echo: false`, rendered | Only "n squared is 36" showed: no source, no values from the two hidden cells. Before, with no visible cell before or after, the workaround had to put both on the one visible cell |
| `examples/version2.qmd`, "Hidden cells", rendered | The `output: false` cell showed its source only; the `include: false` cell showed nothing; the third showed "Range: 12° to 23°" |
| `test/e2e/hidden.qmd` in live preview | The two hidden cells' hosts were registered but not shown; "n squared is 36" |
| Live preview, `preview.engine: auto`, change the hidden `const n = 6` to `7` on disk | "n squared is 49" about 2 s after the save; the hidden source never appeared |

