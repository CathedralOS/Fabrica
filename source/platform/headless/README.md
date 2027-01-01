# Headless CLI & MCP Server (`source/platform/headless/`)

Build plans at root (`build.omg`, `studio_build.omg`, `mcp_build.omg`, `verify_outputs_build.omg`) and eight focused areas.

| Door | Purpose | Modules |
| --- | --- | --- |
| [`solid/`](solid/README.md) | Build, finish, verify and export millimetre solids for downstream product compilers | `solid_arena.omg`, `finish.omg`, `faceted_step.omg` |
| [`factory/`](factory/) | Offline reconstruction experiments, factory CLI and mesh file writers | `factory_analytic_pipe.omg`, `factory_mesh_io.omg`, `factory_tournament_cli.omg` |
| [`cli/`](cli/) | `fabrica-headless` main dispatcher, CAD/export commands, sample device registry | `studio_cli.omg`, `commands.omg`, `commands_cad.omg`, `devices.omg` |
| [`reference/`](reference/) | Offline OEM `.stl`/`.obj` scan inspection, diffing, SubD fitting, STL render & lint CLIs | `ref_inspect.omg`, `ref_diff_cli.omg`, `ref_obj.omg`, `extract_shell_cli.omg`, `fit_subd_cli.omg`, `render_stl_cli.omg`, `scene_lint_cli.omg` |
| [`mcp/`](mcp/) | `fabrica-mcp` JSON-RPC 2.0 server & JSON codec | `mcp_server.omg`, `mcp_json.omg`, `json.omg` |
| [`media/`](media/) | Pure-Omega PNG codec, snapshots, contact sheets, and `[BEFORE|AFTER|REAL]` compare sheets | `png.omg`, `snapshot.omg`, `contact_sheet.omg`, `mesh_contact_sheet.omg`, `compare_sheet.omg`, `verify_media.omg` |
| [`report/`](report/) | Structured report & output verification | `report.omg`, `verify_outputs.omg` |
| [`tests/`](tests/) | Headless unit tests | `headless_test.omg` |
