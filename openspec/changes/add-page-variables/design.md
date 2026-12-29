## Context

The page has one `Reconciler`, stored on `globalThis.__q2ojs`. It defines cells on Notebook Kit's `main` module. Values from `ojs_define` are defined on the same module by `defineData`, which deletes any name missing from the map it is given. Live preview calls `defineData` before every flush, so a second caller would have its values deleted.

The two hosts start differently:

- **Rendered page:** `bootstrap.ts` is a classic script in `<head>`. It waits for the DOM, then defines the data and every cell in one go.
- **Live preview:** the runtime module loads the first time a cell mounts, which can be long after other scripts have run.

### Trials (2026-12-29)

A prototype in a throwaway copy of the repo (at 0ed2af2, q2 `2.0.56-nightly.20261223`) added `define` and the event. The rendered page was checked in headless Chrome with OJS versions 1 and 2, and the reconciler in jsdom:

| Check | Result |
|---|---|
| Values defined in the ready event | cells never showed an error |
| Values defined 300 ms after the page loaded | cells showed "not defined", then recovered |
| Two values changed in one call, 20 times, 30 ms apart | cells never saw one new value with one old value |
| `ojs_define` data re-read or removed | the other script's values stayed |
| Name also supplied by `ojs_define` | "`a` is defined more than once" in cells using it |
| Name also defined by a cell | the same error; cleared when that cell was removed |
| Functions and objects as values | passed through unchanged |

The existing unit tests passed with the prototype. Live preview was not tried.

## Goals / Non-Goals

**Goals:**
- Let any script supply values, without knowing about Notebook Kit or the reconciler.
- Work whichever script loads first.
- Be cheap enough to call on every scroll event.

**Non-Goals:**
- Matching Quarto 1's `window._ojs`. This extension supports only q2, and that object was internal to Quarto 1.
- A general way to control the runtime from outside.

## Decisions

### D1. One function that takes an object

`define({ index: 3, progress: 0 })` sets several values at once. The new values are all in place before any cell recomputes, so a cell using two of them never sees a mix. `define(name, value)` was rejected because callers would have to know that calls made together are also applied together.

Values are passed to cells unchanged, as `ojs_define` values are. Names that aren't in the object are left alone.

### D2. Values are kept apart from `ojs_define` data

The reconciler gets a second map and a `defineExternal` method. Merging the values into `defineData` was rejected because the preview replaces that data on every flush.

### D3. A ready event, sent before cells are defined

`q2ojs:ready` is dispatched synchronously after `window.q2ojs` is set and before the first cell is defined, in both hosts. A listener that calls `define` therefore runs before any cell. Callers use:

```js
const connect = () => window.q2ojs.define({ progress: 0 });
if (window.q2ojs) connect();
else document.addEventListener("q2ojs:ready", connect, { once: true });
```

A promise was rejected because its callbacks run after the current script finishes, by which time the cells are defined.

On a page with no OJS cells the runtime isn't loaded, so there is no `window.q2ojs` and no event.

### D4. Name clashes are Observable's error

If a cell, or `ojs_define`, already supplies the name, cells that use it show "defined more than once". Letting one side win quietly was rejected because the author would see a wrong value with no explanation. Extensions should use names that authors are unlikely to choose, and document them.

### D5. A separate public object

`window.q2ojs` holds only `define`. Making `__q2ojs` public was rejected because every reconciler method would then have to be kept stable.

## Risks / Trade-offs

- [The interface is hard to change once used] → It is one function and one event. Adding to it later is safe.
- [A caller updates values faster than cells can redraw] → Observable recomputes with the latest values and may skip some in between. This happened in the trial with version 1. The README says not to rely on seeing every value.
- [Two scripts define the same name] → The later call wins, as for repeated calls from one script.

## Open Questions

- When live preview moves to another document, do values last, or must the other script define them again? Task 2.2 finds out.
