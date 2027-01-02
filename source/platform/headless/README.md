# Headless CLI & MCP Server (`source/platform/headless/`)

Build plans at root (`build.omg`, `studio_build.omg`, `mcp_build.omg`, `verify_outputs_build.omg`) and eight focused areas.

| Door | Purpose | Modules |
| --- | --- | --- |
| [`solid/`](solid/README.md) | Build, finish, verify and export millimetre solids for downstream product compilers | `solid_arena.omg`, `finish.omg`, `faceted_step.omg` |
| [`factory/`](factory/) | Offline reconstruction experiments, factory CLI and mesh file writers | `qualify.omg`, `factory_analytic_pipe.omg`, `factory_mesh_io.omg`, `factory_tournament_cli.omg` |
| [`cli/`](cli/) | `fabrica-headless` main dispatcher, CAD/export commands, sample device registry | `studio_cli.omg`, `commands.omg`, `commands_cad.omg`, `devices.omg` |
| [`reference/`](reference/) | Offline OEM `.stl`/`.obj` scan inspection, diffing, SubD fitting, STL render & lint CLIs | `ref_inspect.omg`, `ref_diff_cli.omg`, `ref_obj.omg`, `extract_shell_cli.omg`, `fit_subd_cli.omg`, `render_stl_cli.omg`, `scene_lint_cli.omg` |
| [`mcp/`](mcp/) | `fabrica-mcp` JSON-RPC 2.0 server & JSON codec | `mcp_server.omg`, `mcp_json.omg`, `json.omg` |
| [`media/`](media/) | Pure-Omega PNG codec, snapshots, contact sheets, and `[BEFORE|AFTER|REAL]` compare sheets | `png.omg`, `snapshot.omg`, `contact_sheet.omg`, `mesh_contact_sheet.omg`, `compare_sheet.omg`, `verify_media.omg` |
| [`report/`](report/) | Structured report & output verification | `report.omg`, `verify_outputs.omg`, [installed file parity](report/files/README.md) |
| [`tests/`](tests/) | Headless unit tests | `headless_test.omg` |

## Compare installed files to a clean generation

Build the [standalone file verifier](report/files/README.md) and pass the two
roots, followed by optional basename prefix and suffix filters. It checks both
trees recursively. Layout can differ, but selected names must be unique in
each tree and the bytes of every pair must match.

```sh
omega build --offline --build-dir build/verify-files source/platform/headless/report/files/build.omg
build/verify-files/verify_files installed clean-output part- .stl
```

## Screen a finished part

From the Fabrica root with Omega on the path, build and run the standalone command.

```sh
omega build --offline --build-dir build/inspection source/platform/headless/studio_build.omg
build/inspection/fabrica_headless_cli qualify shell.stl /tmp/shell
```

[qualify.omg](factory/qualify.omg) reads one binary STL in millimetres.
Keep the original coordinates and orient the intended mold draw along ±Y.
Use a basename of 1–55 ASCII letters, digits, periods, underscores or hyphens.
Capacity is 32,768 welded vertices and 65,536 triangles. The importer rejects
truncation, trailing bytes, nonfinite coordinates or normals, magnitudes above
1,000,000, and welds that change positions. The kernel checks paired edges,
winding, positive signed volume and degenerate triangles. It does not certify
freedom from self-intersection.

The command writes `/tmp/shell.manifest.json` and `/tmp/shell.report.json`.
The [manifest](../../factory/qualification/README.md) identifies the exact input by SHA-256. Witness coordinates
are in the source frame and face indices start at zero in STL record order.
Exit 0 means both reports were written. A failed check appears in the report.
Exit 2 indicates an input, screening or output error. Use a fresh prefix so
a failed run cannot be confused with earlier results.

[Process screening](../../design/process/README.md) uses assumed MJF PA12
and injection ABS wall limits, triangle draft and sampled obstruction rays
along ±Y. The screen always withholds manufacturing release. Check material,
tolerance, parting strategy and assembly clearances separately.

The `binary-mm-pull-y-v2` manifest also includes a separate [wall deficit sweep](../../design/process/README.md#find-local-wall-deficits) in the associated report. It tests a nominal 1.20 mm FDM limit and a 0.98 opposing cosine at every triangle centre. Read codes 5110–5112 beside the 96-stratum process checks. The FDM limit carries no shrink or material allowance. A single short exit is enough to reject this target. Check the witness against the part and intended process. A thin edge can be intentional.

## Interpret dfm-check

`dfm-check` reports a coarse single-device mesh screen. The `single-part-envelope-v2` JSON renames `manifold_ok` to `closure_ok`, the per-profile `wall_ok` to `min_bbox_span_ok`, and the top-level `min_wall_um` to `nominal_wall_um`. The per-profile `min_wall_um` is the requested limit. The report says `wall_measured: false`. Closure checks area-vector cancellation, face degeneracy, indices and signed volume. `fits_bed` compares unplaced axis spans. Check local walls using `qualify` and [job placement](../../manufacturing/three_mf) independently. The legacy [Omega report](../../geometry/mechanics/structural/dfm_print.omg) retains its field names.
