/**
 * The `ojs: version:` document setting: which Observable syntax a bare `{ojs}`
 * cell uses. `1` is Observable 1.0 syntax (`{ojs1}`), `2` is Observable
 * JavaScript 2.0 (`{ojs2}`). `{ojs1}` and `{ojs2}` cells ignore it.
 */
export type OjsVersion = 1 | 2;

export const DEFAULT_VERSION: OjsVersion = 2;

/** Read the setting from the execute options' merged document metadata. */
export function bareVersion(options: object): OjsVersion {
  const metadata = (options as { format?: { metadata?: { ojs?: { version?: unknown } } } }).format?.metadata;
  const value = metadata?.ojs?.version;
  if (value === undefined) return DEFAULT_VERSION;
  const version = Number(value);
  if (version === 1 || version === 2) return version;
  throw new Error(`ojs: version must be 1 or 2, not ${JSON.stringify(value)}`);
}
