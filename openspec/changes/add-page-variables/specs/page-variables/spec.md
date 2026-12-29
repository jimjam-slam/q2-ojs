## ADDED Requirements

### Requirement: Other scripts can define variables for cells
On a page with OJS cells, `window.q2ojs.define(values)` SHALL define each name in the `values` object as a variable that cells in either OJS version can use, with its value unchanged.

#### Scenario: Value used by a cell
- **WHEN** a script calls `q2ojs.define({ progress: 0.5 })` and a cell computes `progress * 100`
- **THEN** the cell shows `50`

#### Scenario: Function as a value
- **WHEN** a script defines `double` as a function and a cell calls `double(4)`
- **THEN** the cell receives the function and shows its result

### Requirement: Variables can be updated
Calling `define` again with a name SHALL replace that variable's value, and cells that use it SHALL recompute. Names not in the call SHALL keep their values.

#### Scenario: Updated value
- **WHEN** a script defines `progress` as `0` and later as `1`
- **THEN** cells that use `progress` recompute with `1`, and cells that don't are not run again

#### Scenario: Other names
- **WHEN** a script defines `index` and `progress`, then calls `define` with only `progress`
- **THEN** `index` keeps its value

### Requirement: Values given together change together
All the values in one call to `define` SHALL be in place before any cell recomputes.

#### Scenario: Cell using two values
- **WHEN** `index` is 2 and `progress` is 1, a script calls `define({ index: 3, progress: 0 })`, and a cell computes `index + progress`
- **THEN** the cell shows `3` before and after the call, and never `4` or `2`

### Requirement: Scripts are told when they can define variables
The page SHALL dispatch `q2ojs:ready` on `document` when `window.q2ojs` becomes available and before any cell is defined. This SHALL apply to rendered pages and to live preview.

#### Scenario: Starting values
- **WHEN** a listener for `q2ojs:ready` defines `progress`, and a cell uses `progress`
- **THEN** the cell never shows an error saying that `progress` is not defined

#### Scenario: Script that runs late
- **WHEN** a script runs after `q2ojs:ready` was dispatched and calls `window.q2ojs.define`
- **THEN** cells that use the names recompute, and any "not defined" errors for them clear

#### Scenario: Cells in live preview
- **WHEN** a script is waiting for `q2ojs:ready` and the first OJS cell appears in live preview
- **THEN** the event is dispatched and the script's values are available to that cell

#### Scenario: Page with no cells
- **WHEN** a page has no OJS cells
- **THEN** `window.q2ojs` is undefined and the event is not dispatched

### Requirement: Variables are independent of ojs_define data
Reading `ojs_define` data again SHALL NOT remove or change variables defined with `define`, and `define` SHALL NOT change `ojs_define` data.

#### Scenario: Data re-read in preview
- **WHEN** live preview re-reads `ojs_define` data after an edit
- **THEN** variables from `define` keep their values

### Requirement: Name clashes are shown
When a name given to `define` is also defined by a cell or by `ojs_define`, cells that use it SHALL show an error saying that the name is defined more than once. Other cells SHALL run normally.

#### Scenario: Cell with the same name
- **WHEN** a script defines `progress` and a cell also defines `progress`
- **THEN** a cell that uses `progress` shows an error naming it

#### Scenario: Clash removed
- **WHEN** the cell that defines `progress` is deleted in live preview
- **THEN** the error clears and other cells use the script's value
