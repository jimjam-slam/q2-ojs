## 1. Defining variables

- [ ] 1.1 Add `defineExternal` to the reconciler, with its values kept apart from `ojs_define` data; verify with unit tests for updating, leaving other names alone, re-reading `ojs_define` data, and both kinds of name clash
- [ ] 1.2 Add `window.q2ojs` and the `q2ojs:ready` event, and call them from the rendered-page bootstrap before cells are defined; verify with a unit test that a listener runs before the first cell

## 2. Hosts

- [ ] 2.1 Check a rendered page in a browser with OJS versions 1 and 2; verify that starting values cause no errors, that a late script recovers, and that values given together change together, and record the results in `docs/verification.md`
- [ ] 2.2 Call the same code from the preview runtime before the first cell registers; verify in `q2 preview` that values survive edits to prose and cells, and record what happens when the preview moves to another document
- [ ] 2.3 Verify that a page with no OJS cells has no `window.q2ojs`

## 3. Documentation and release

- [ ] 3.1 Add a README section for extension authors: the connection snippet, name clashes, and that quick updates may be skipped; verify by running the snippet as written
- [ ] 3.2 Release a version that includes this; verify that `q2 add` installs it and that the README names the version
