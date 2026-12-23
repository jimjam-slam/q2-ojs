# Observable JavaScript for Quarto 2

A Quarto engine extension that brings Observable JavaScript (OJS) to
[Quarto 2 (q2)](https://github.com/quarto-dev/q2), built on Observable's
[Notebook Kit](https://github.com/observablehq/notebook-kit).

> [!WARNING]
> Built against a q2 nightly (`2.0.56-nightly.20261223`). q2 is pre-release and
> its extension surfaces are changing.

With `q2-ojs` installed in your Quarto project, you can add **`{ojs}`** code cells to your q2 documents, just as in Quarto 1.

Observable JavaScript comes in two flavours:

- **Version 2** (the default) is the language of Observable Notebooks 2.0 and
  Observable Framework: plain JavaScript where top-level declarations
  are reactive and `display()` shows values.
- **Version 1** is the syntax of original Observable notebooks and Quarto 1's
  `{ojs}` cells (`viewof`, `mutable`, named cells, notebook imports).

If you're migrating a Quarto 1 document that uses version 1 OJS to q2, you'll need to specify the OJS version in the document frontmatter (or `_quarto.yml`) using `ojs: version:`:

```yaml
ojs:
  version: 1   # 1 or 2; the default is 2
```

The extension also ships a preview component for use with `q2 preview` and
Quarto Hub. To use it, add the component to your frontmatter (you may need to
check where the extension is installed — see [Installing](#installing) below):

```yaml
render-components:
  - \_extensions/ojs/dist/ojs-preview.tsx
```

See [Live preview](#live-preview-optional) below for what it does and how to
set it up.

## Requirements

- q2 `2.0.55` or later. It lets an extension claim `{ojs}` cells
  ([quarto-dev/q2#1646](https://github.com/quarto-dev/q2/pull/1646)) and keep
  the code of `output: false` and `include: false` cells
  ([quarto-dev/q2#1676](https://github.com/quarto-dev/q2/pull/1676)). With an
  older q2, `{ojs}` cells stay code blocks, or hidden cells don't run.
- Node.js 24 or newer, which q2 uses to run TypeScript engines. Point
  `QUARTO_NODE` at it if it isn't first on your `PATH`.

## Installing

Use q2's `q2 add` (_not_ `quarto add`), from your project's folder (or, for a single document outside a
project, from the document's folder):

```bash
q2 add jimjam-slam/q2-ojs    # from GitHub
q2 add path/to/q2-ojs        # from a local checkout or a .zip/.tar.gz of one
```

If you're using the live preview component, you'll need to check where it has
installed, as this varies with the installation method:

| Installed from | Installed to |
|---|---|
| GitHub (`q2 add jimjam-slam/q2-ojs`) | `_extensions/jimjam-slam/ojs/` |
| A local folder or archive | `_extensions/ojs/` |

## Writing cells

Cells in version 2 OJS look like this:

````markdown
```{ojs}
const radius = view(Inputs.range([5, 50], {value: 20, label: "Radius"}));
```

```{ojs}
const area = Math.PI * radius ** 2;
display(`Area: ${area.toFixed(0)}`);
```
````

Cells in version 1 look like this:

````markdown
```{ojs}
viewof radius = Inputs.range([5, 50], {value: 20, label: "Radius"})
```
````

Cell options go in `//|` lines at the top of a cell. `echo`, `output` and
`include` can also be set for a whole document under `execute:`, and a cell's
own option wins.

| Option | Effect |
|---|---|
| `//| echo: false` | Hide the source; the cell still runs. |
| `//| output: false` | Hide the cell's values; the cell still runs. Errors are still shown. |
| `//| include: false` | Hide the source and the values; the cell still runs. |
| `//| label: name` | Give the cell a stable identity, so live preview keeps its state while you edit it. |

Cells are compiled when the document renders. A syntax error, or a name
defined in more than one cell (including `viewof x` alongside `x`), fails the
render with the file, line and column of each problem:

```
Error: Execution failed in ojs: 2 problems in OJS cells:
  …/report.qmd:10:7: ojs cell: Unexpected token
  `x` is defined in more than one cell (…/report.qmd:6, …/report.qmd:14)
```

As part of Notebook Kit, you get access to a number of JavaScript libraries:

- `d3`
- Observable `Plot`
- Observable `Inputs`
- Templating with `htl`, `md`, `tex`, `svg`
- and more.

In version 2 documents, import from npm with
`import {median} from "npm:d3-array"`. In version 1 documents, static `import`
loads Observable notebooks (`import {chart} from "@d3/bar-chart"`), as it did
in Quarto 1; use `require("d3-array@3")` (UMD packages) or
`import("https://…")` for npm packages.

### Data from other languages

`ojs_define()` works only from **R, with knitr listed before this engine**:
`engine: [knitr, ojs]`. q2 defines it for R and doesn't yet for Python or
Julia; see [quarto-dev/q2#1702](https://github.com/quarto-dev/q2/issues/1702)
and [#7](https://github.com/jimjam-slam/q2-ojs/issues/7).

#### R

````markdown
---
engine: [knitr, ojs]
---

```{r}
ojs_define(cars = head(mtcars, 3))
```

```{ojs}
// this is ojs version 2 syntax
const rows = transpose(cars);
```
````

As in Quarto 1, data frames arrive column-oriented and `transpose()` turns them
into rows. **The `engine: [knitr, ojs]` line is required.** Without it, R
fails with `could not find function "ojs_define"`: q2 only defines
`ojs_define()` when knitr sees an `{ojs}` cell, and by default this engine runs
first, so q2 has already laid that cell out.

#### Python and Julia

Python and OJS cells work together in one document, in any engine order, but
q2's Jupyter engine doesn't define `ojs_define()`, as Quarto 1's did. Calling
it fails with `NameError: name 'ojs_define' is not defined`. This extension
doesn't presently provide it either. If you need it before q2 does, a cell like this one
defines a stand-in in your own document, writing the same payload R's
`ojs_define()` writes:

````markdown
```{python}
#| echo: false
import json
from IPython.display import HTML, display

def ojs_define(**values):
    payload = {"contents": [{"name": name, "value": value} for name, value in values.items()]}
    # Keep "</script>" in a value from ending the element early.
    text = json.dumps(payload).replace("</", "<\\/")
    display(HTML(f'<script type="ojs-define">{text}</script>'))
```

Then use it like:

```{python}
ojs_define(temperatures = {"day": [1, 2, 3], "celsius": [12.5, 19.0, 23.25]})
```

```{ojs}
const rows = transpose(temperatures);
```
````

It needs no `engine:` line. Values must be JSON-serializable, so convert a
pandas data frame first; `df.to_dict(orient="list")` gives the column-oriented
shape R sends, which `transpose()` turns into rows (not tested here). Julia
would need the same kind of stand-in, but hasn't been tried.

### Live preview (optional)

Rendered pages, and `q2 preview --static`, work without any extra setup. The
live `q2 preview`, and Quarto Hub, draw pages in the browser, so on their own
they show OJS cells as code with an empty output.

Adding the preview component makes OJS cells run there too:

- cells run as soon as the page opens, from the engine's last run;
- a cell you edit is compiled in the browser as you type, with the document's
  `ojs: version:`, without re-executing anything;
- inputs keep their state (a slider's value, say) across edits, including
  edits to the cell itself once the engine runs again;
- a cell that stops compiling while you type keeps its last good output under
  an error badge.

Add it to the front matter of each document you want to preview this way
(`_quarto.yml` doesn't work for this yet; see the known gaps):

```yaml
render-components:
  - \_extensions/ojs/dist/ojs-preview.tsx
```

The path is relative to the document and depends on where the extension was
installed: from GitHub, it's `\_extensions/jimjam-slam/ojs/dist/ojs-preview.tsx`.
For a document in a subfolder, start it from the project root with a `/`
(`/\_extensions/ojs/dist/ojs-preview.tsx`).

Keep the backslash before the leading `_`. q2 parses front-matter strings as
markdown, quoted or not, so `"_extensions/…"` starts emphasis and fails; the
backslash escapes it.

We recommend letting q2 re-run the engine whenever you save:

```yaml
# _quarto.yml
preview:
  engine: auto
```

With the default, `manual`, the preview shows a Re-execute button once code has
changed. Until the engine runs again, an edited version 1 block's outputs all
follow the block, rather than each following its own expression. In Quarto
Hub, the engine only re-runs on edits that are saved to disk (`--allow-edit`).

The first time a page with OJS cells is previewed, Notebook Kit is loaded from
jsDelivr (pinned to 2.8.0), so live preview needs the network at that point.

## Troubleshooting

### "Engine 'ojs' is registered but its runtime is not available"

q2 found this extension but couldn't find a Node.js it can run it with. q2
runs TypeScript engine extensions with **Node.js 24 or newer**. It looks in
`QUARTO_NODE` first, then for `node` on your `PATH`, then in common install
locations. An older Node (such as 22) counts as not found. q2's message
doesn't say this yet.

Check which Node q2 would find:

```bash
node --version
```

If that's older than 24, or `node` isn't found, install Node.js 24 or newer
(from [nodejs.org](https://nodejs.org) or a version manager), or point
`QUARTO_NODE` at one you already have:

```bash
# macOS and Linux
export QUARTO_NODE=/path/to/node
```

```powershell
# Windows (PowerShell): this session only
$env:QUARTO_NODE = "C:\Program Files\nodejs\node.exe"
# Windows: for new sessions from now on
setx QUARTO_NODE "C:\Program Files\nodejs\node.exe"
```

Then render again.

### Version 1 cells fail as version 2 in live preview

If version 1 code fails in live preview even though the document sets
`ojs: version: 1` (for example `viewof x = …` gives
`SyntaxError: Unexpected token`, and `x = 1` gives
`SyntaxError: Assignment to external variable`), the engine probably hasn't
run. The preview component
can't read front matter: it learns the document's version from the engine's
output on the page, and without that output it assumes version 2.

Check that `q2 render` works for the document. If it fails with the error
above, fix Node first; live preview picks up the version once the engine
runs.

### Live preview shows OJS cells as code

- **The component isn't listed.** Each document that should run cells in
  live preview needs `render-components:` in its own front matter; see
  [Live preview](#live-preview-optional).
- **The path doesn't match where the extension was installed.**
  `q2 add jimjam-slam/q2-ojs` installs to `_extensions/jimjam-slam/ojs/`, so
  the path is `\_extensions/jimjam-slam/ojs/dist/ojs-preview.tsx`. The
  documents in `examples/` use `\_extensions/ojs/…`, which matches this
  repository's layout; change the path if you copy them into a project.
- **The engine hasn't run,** in which case cells may run but fail; see the
  two entries above.

## Known gaps

**Needs a small q2 change to fix:**

- **`ojs_define` works only from R, and only with `engine: [knitr, ojs]`.**
  ([quarto-dev/q2#1702](https://github.com/quarto-dev/q2/issues/1702),
  [#7](https://github.com/jimjam-slam/q2-ojs/issues/7))
  - R: q2 defines `ojs_define()` only when a regex finds an `{ojs}` fence in
    knitr's input, which in an implicit engine order has already been laid
    out. Without the line, R fails with `could not find function "ojs_define"`.
  - Python and Julia: Quarto 1 defined it in Jupyter kernels with its setup
    code. q2's Jupyter engine runs setup code in each kernel too
    (`jupyter_setup_code`), but it doesn't include `ojs_define`, and an
    extension can't add to it. A document can define a stand-in itself (see
    above). Julia hasn't been tried.
- **Errors are all-or-nothing at render time.** q2 drops warnings from
  TypeScript engines, so the engine can't report a problem without failing the
  render.
- **The preview component must be listed in each document's front matter.**
  Neither route that should make it automatic reaches the live preview yet.
  `contributes: metadata: render-components:` in `_extension.yml` merges into
  every document (`q2 get-config` shows it), and so does `render-components:` in
  `_quarto.yml`, but the preview ignores both. Two small q2 changes would fix it:
  - add `render-components` to `FORMAT_PATH_KEYS`
    (`crates/quarto-core/src/project/format_paths.rs`), as `components` already
    is, so an extension-relative path like `dist/ojs-preview.tsx` is rebased; a
    project-root path would otherwise depend on where the extension was
    installed (`q2 add jimjam-slam/q2-ojs` installs to
    `_extensions/jimjam-slam/ojs/`);
  - make the preview read plain strings as well as markdown. Front-matter
    strings are parsed as markdown, but `_quarto.yml` and `_extension.yml`
    values are kept literal (q2's `InterpretationContext`), and the preview
    only reads markdown inlines (`.c[0].c` in `extractRenderComponentPaths`,
    `ts-packages/preview-renderer/src/utils/renderComponents.ts`), so it
    silently drops paths from either file.

  With both, this extension's `_extension.yml` could contribute the component,
  and every document in a project with the extension installed would get live
  preview without any setup.
- **Render components can't read document metadata**, so the preview component
  takes a document's `ojs: version:` from the engine's output on the page. A
  new document, or one whose every cell has been edited since the engine last
  ran, uses the default, 2, until the engine runs.
- **Quarto Hub warns that no OJS engine is installed** (`Q-18-18`) after an
  edit, while it renders the page in the browser, even when the extension is
  installed.
- **Live preview crashes when a multi-engine document fails.** If a document with
  `engine: [knitr, ojs]` has an error in either engine, q2's preview UI goes blank
  ("Minified React error #31"). Single-engine failures are handled fine. (Seen
  with q2 `0.36.0-nightly.20261024`; not rechecked since.)
- **`q2 preview --static` hides render errors.** The page falls back to its
  unexecuted form (all output, including R's, missing), and the error only
  appears in the terminal. (Seen with q2 `0.36.0-nightly.20261024`; not
  rechecked since.)
- **Without the extension installed**, q2 renders `{ojs}` cells as code and
  warns (`Q-18-18`).

**Limits:**

- HTML output only; other formats show the code.
- No inline `` ${…} `` expressions in prose, and no `panel`, `layout` or figure
  cross-references for cells.
- The OJS runtime ships with the rendered page (one copy per website, in
  `site_libs`), so it needs no network. Notebook Kit's standard library
  (`d3`, `Plot`, `Inputs` and others) does: it loads from jsDelivr when first
  used, without version pins.
- `require` only loads UMD/AMD packages (as in Quarto 1).
- No Shiny (`server: shiny`) support.
- TypeScript in cells isn't type-checked (Notebook Kit strips types).
- The preview component is about 137 KB, most of it the Observable 1.0 parser
  that splits version 1 blocks. It loads only in live preview, never on
  rendered pages.

**Resolved along the way:** the preview component overrides q2's `CodeBlock`,
which originally risked breaking mermaid diagrams; it hands non-OJS blocks back
to q2's built-in (`window.__Q2_PREVIEW_RENDERER__.previewRegistry.CodeBlock`), so
mermaid still works. That relies on an experimental q2 global.

## Building from source

```bash
npm install
npm run build   # engine (q2's bundler), page runtime and preview component (esbuild)
npm test        # unit tests (node --test); the runtime tests use jsdom
```

Building and testing need Node.js 24. `npm run build` needs `q2` on `PATH`, at
`.tools/q2/q2`, or named in `Q2`. It also installs the built extension into
`examples/` and `test/e2e/` for rendering. `OJS_DEBUG_BUILD=1 npm run build`
keeps the bundles readable.

Notes for developers:

- This started as a proof of concept for
  [quarto-dev discussion #14877](https://github.com/orgs/quarto-dev/discussions/14877),
  which asked whether OJS could live entirely in a third-party extension.
- The engine compiles cells at render time and returns them to q2 as an
  execution record; q2 lays out the page (source boxes, code copying, `echo`
  and the other cell options). The page runtime then runs the compiled cells.
- The built files in `_extensions/ojs/dist/` are committed, so installing
  needs no build step. The TypeScript sources in `src/` are installed with the
  extension, but nothing uses them at render time.
- `q2 install` is only for TinyTeX and Chromium; extensions are installed with
  `q2 add`.

Layout:

| Path | What |
|---|---|
| `_extensions/ojs/src/ojs-engine.ts` | The engine: claims, the execution record, errors, the runtime dependency |
| `_extensions/ojs/src/engine/` | Finding and compiling cells, error locations, building the record |
| `_extensions/ojs/src/shared/` | Cell options, cell keys, splitting and compiling, used by both the engine and the browser |
| `_extensions/ojs/src/runtime/` | The page runtime: one reconciler per page, built-ins, `ojs_define` |
| `_extensions/ojs/src/preview/` | The live-preview component and its host registry |
| `scripts/build.mjs` | Builds and installs everything |
| `examples/` | Example documents |
| `test/unit/`, `test/e2e/` | Unit tests; documents to render by hand (see `docs/verification.md`) |
| `docs/verification.md` | What was checked end to end, and what was seen |
| `openspec/changes/ojs-engine-extension-poc/` | The proof of concept's proposal, design (with every spike's findings), specs and tasks |

## Credits

Built on [Observable Notebook Kit](https://github.com/observablehq/notebook-kit)
and the [Observable runtime](https://github.com/observablehq/runtime), with
[d3-require](https://github.com/d3/d3-require) for Quarto 1's `require`, and
[`@observablehq/parser`](https://github.com/observablehq/parser) 4.5.0 for
splitting version 1 blocks as Quarto 1 does.
