/**
 * The live-preview component (design D7): a `render-components:` override of
 * `CodeBlock`. List it in a document's front matter as
 *
 *     render-components:
 *       - \_extensions/ojs/dist/ojs-preview.tsx
 *
 * (escape the `_`: front matter is parsed as markdown; spike S6).
 *
 * q2 transpiles the file with Babel and loads it as a blob-URL module with
 * `window.React`, so the build emits plain JavaScript with no imports. OJS
 * blocks get a thin host; everything else goes to q2's own `CodeBlock`
 * (`MermaidCodeBlock`), so mermaid keeps working.
 *
 * When q2 presents the engine's execution record, a current cell arrives as
 * q2's own source box (left to q2) and, per cell the engine compiled, a raw
 * HTML `.ojs-cell` output carrying the key and compiled definition. The
 * `RawBlock` override turns each of those into a host. q2 doesn't re-run the
 * engine while you type, so a cell you edit arrives as a raw `{ojs}` fence
 * instead, which `CodeBlock` compiles in the browser.
 */

import { booleanOption, parseCell } from "../shared/cell.ts";
import type { CellDefinition, OjsLanguage } from "../shared/compile.ts";
import type { HostInput } from "./hosts.ts";

/** The preview runtime module's source, injected by the build. */
declare const __OJS_PREVIEW_RUNTIME__: string;

interface PreviewRuntime {
  register(host: HTMLElement, input: HostInput): void;
  unregister(host: HTMLElement): void;
}

type Attr = [string, string[], [string, string][]];
interface CodeBlockNode {
  t: "CodeBlock";
  c: [Attr, string];
}
interface RawBlockNode {
  t: "RawBlock";
  c: [string, string];
}
interface NodeArgs<N = CodeBlockNode> {
  node: N;
  [other: string]: unknown;
}

// The preview's own React, provided as a global (React's types aren't a dependency here).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ReactGlobal = any;

const w = window as unknown as {
  React: ReactGlobal;
  __Q2_PREVIEW_RENDERER__?: { previewRegistry?: Record<string, (args: NodeArgs<never>) => unknown> };
  __q2ojsPreviewRuntime?: Promise<PreviewRuntime>;
};
const React = w.React;
const builtin = (name: string) => w.__Q2_PREVIEW_RENDERER__?.previewRegistry?.[name];
const builtinCodeBlock = () => builtin("CodeBlock");

/** Load the runtime module once per page, the first time an OJS cell mounts. */
function loadRuntime(): Promise<PreviewRuntime> {
  if (!w.__q2ojsPreviewRuntime) {
    const url = URL.createObjectURL(new Blob([__OJS_PREVIEW_RUNTIME__], { type: "text/javascript" }));
    w.__q2ojsPreviewRuntime = import(/* @vite-ignore */ url) as Promise<PreviewRuntime>;
  }
  return w.__q2ojsPreviewRuntime;
}

interface OjsBlock {
  input: HostInput;
  /** The source to echo, without `//|` option lines. */
  echoSource: string;
  echo: boolean;
}

const RAW = /^\{(ojs)\}$/;

function attribute(attrs: [string, string][], name: string): string | undefined {
  // Accept the attribute with or without its `data-` prefix.
  return attrs.find(([k]) => k === `data-${name}` || k === name)?.[1];
}

/** Recognize the two forms of an OJS cell in the preview's AST (spec ojs-preview). */
function ojsBlock(node: CodeBlockNode): OjsBlock | null {
  const [[, classes, attrs], text] = node.c;
  const raw = classes.map((c) => RAW.exec(c)?.[1]).find((l) => l !== undefined);
  if (raw) {
    const cell = parseCell(text);
    return {
      input: { language: raw as OjsLanguage, source: text },
      echoSource: cell.body,
      echo: booleanOption(cell.options, "echo", true),
    };
  }
  if (classes.includes("ojs-source")) {
    const key = attribute(attrs, "ojs-key");
    const mode = attribute(attrs, "ojs-mode");
    if (!key || (mode !== "ojs" && mode !== "js")) return null;
    return {
      input: { language: mode === "ojs" ? "ojs1" : "ojs2", source: text, key, output: attribute(attrs, "ojs-output") !== "false" },
      echoSource: text,
      echo: attribute(attrs, "ojs-echo") !== "false",
    };
  }
  return null;
}

/** A ref for an element React never fills, registered with the runtime as a host. */
function useHost(input: HostInput) {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const inputKey = JSON.stringify(input);

  // Register every change at once. React often hands an existing component a
  // different cell when blocks shift, and only the registry can tell that apart
  // from an edit (it debounces edits; spike S14).
  React.useEffect(() => {
    const host = hostRef.current;
    if (host) loadRuntime().then((runtime) => runtime.register(host, input));
  }, [inputKey]);

  React.useEffect(() => {
    const host = hostRef.current;
    return () => {
      if (host) w.__q2ojsPreviewRuntime?.then((runtime) => runtime.unregister(host));
    };
  }, []);
  return hostRef;
}

/** The thin host: the echo, plus an element React never fills. */
function OjsCell({ args, block }: { args: NodeArgs; block: OjsBlock }) {
  const hostRef = useHost(block.input);
  const Builtin = builtinCodeBlock();
  const [[id], ] = args.node.c;
  const echoNode: CodeBlockNode = { ...args.node, c: [[id, ["js"], []], block.echoSource] };
  return React.createElement(
    "div",
    { className: "ojs-preview-cell" },
    block.echo && Builtin ? React.createElement(Builtin as never, { ...args, node: echoNode }) : null,
    React.createElement("div", { ref: hostRef, className: "ojs-preview-host", ...outputIsNotSource }),
  );
}

/**
 * With editing on (`--allow-edit`, Quarto Hub), the preview opens a block's
 * editor on pointer-up anywhere inside it, and its arrow, Enter and Space keys
 * move between or open blocks. Its handlers are React ones on an ancestor, so
 * stopping the synthetic events here keeps the cell's inputs usable; the cell's
 * source still opens the editor. Pointer moves still reach it (for the hover
 * state); the outline over output is hidden in CSS (`ojs.css`).
 *
 * q2 doesn't make cells presented from a record editable in place, so today
 * this matters for raw `{ojs}` fences (cells edited since the last render);
 * record outputs get the same guard in case that changes.
 */
const stop = (e: { stopPropagation(): void }) => e.stopPropagation();
const outputIsNotSource = { onPointerDown: stop, onPointerUp: stop, onKeyDown: stop };

export const CodeBlock = (args: NodeArgs) => {
  const block = ojsBlock(args.node);
  if (block) return React.createElement(OjsCell, { args, block });
  const Builtin = builtinCodeBlock();
  if (Builtin) return React.createElement(Builtin as never, args);
  return React.createElement("pre", null, React.createElement("code", null, args.node.c[1]));
};

/**
 * One output of an execution record: the engine's `.ojs-cell` markup (see
 * `engine/record.ts`). Its definition was compiled at render time, so the
 * host registers it as is, under the engine's key.
 */
function recordOutput(node: RawBlockNode): HostInput | null {
  const [format, text] = node.c;
  if (format !== "html" || !text.includes("ojs-cell")) return null;
  const template = document.createElement("template");
  template.innerHTML = text; // inert: nothing in a template runs or loads
  const cell = template.content.querySelector<HTMLElement>(".ojs-cell");
  const key = cell?.dataset.ojsKey;
  const mode = cell?.dataset.ojsMode;
  if (!cell || !key || (mode !== "ojs" && mode !== "js")) return null;
  let definition: CellDefinition | null = null;
  try {
    definition = JSON.parse(cell.querySelector(".ojs-def")?.textContent ?? "null");
  } catch {
    definition = null;
  }
  return {
    language: mode === "ojs" ? "ojs1" : "ojs2",
    source: "",
    key,
    output: cell.dataset.ojsOutput !== "false",
    definition,
  };
}

function OjsOutput({ input }: { input: HostInput }) {
  const hostRef = useHost(input);
  return React.createElement("div", { ref: hostRef, className: "ojs-preview-host", ...outputIsNotSource });
}

export const RawBlock = (args: NodeArgs<RawBlockNode>) => {
  const input = recordOutput(args.node);
  if (input) return React.createElement(OjsOutput, { input });
  const Builtin = builtin("RawBlock");
  if (Builtin) return React.createElement(Builtin as never, args);
  return null;
};
