// Quarto 1's Observable parser (@observablehq/parser 4.5.0), installed as `parser-q1`.
// Notebook Kit's own copy (6.x) only parses one cell; this one parses a module.
declare module "parser-q1" {
  export function parseModule(input: string, options?: object): { cells: { start: number; end: number }[] };
}
