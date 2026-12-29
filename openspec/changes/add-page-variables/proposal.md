## Why

Other extensions have values that OJS cells could use, such as how far the reader has scrolled. There is no supported way to pass them in: `ojs_define` data is read from the page once and can't be updated, and the runtime on `globalThis.__q2ojs` is internal. [Closeread](https://github.com/qmd-lab/closeread) needs this for its Quarto 2 version, which drives OJS graphics from the reader's scroll position.

## What Changes

- Add `window.q2ojs.define({ name: value, … })`, which defines variables that cells can use. Calling it again updates them, and cells that use them recompute.
- Dispatch a `q2ojs:ready` event on `document` once `define` is available and before any cell is defined, so that starting values are in place when cells first run.
- Provide both on rendered pages and in live preview.
- Document them in the README for extension authors.

Not in this change: reading cell values from outside, removing a variable, defining `viewof` or `mutable` variables, and passing values from Python or Julia ([#7](https://github.com/jimjam-slam/q2-ojs/issues/7)).

## Capabilities

### New Capabilities
- `page-variables`: how another script on the page gives OJS cells variables and updates them.

### Modified Capabilities
<!-- None: `ojs_define` data and the host API in `ojs-runtime` keep their behavior. -->

## Impact

- **Code**: one method on the reconciler, a small module that adds `window.q2ojs`, and one call to it from each of the rendered-page bootstrap and the preview runtime.
- **Public interface**: `window.q2ojs` and `q2ojs:ready` are the first parts of the page runtime that other code is meant to use, so changing them later is a breaking change. `__q2ojs` stays internal.
- **Documents**: no change to existing documents.
- **Closeread**: its `observable-bridge` change depends on a release that includes this.
