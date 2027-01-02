# Geometry (`source/geometry/`)

Start with [build.omg](build.omg). The table groups shape authoring, CAD exchange and validation.

| Door | Purpose | Key Entry Points |
| --- | --- | --- |
| [`core/`](core/) | Foundational mesh, normals, sketches, profiles, tessellation | `core/mesh.omg`, `core/normals.omg`, `core/sketch.omg`, `core/tessellate.omg`, `core/solid.omg` |
| [`solid_kernel/`](solid_kernel/) | Unified 2-manifold B-Rep / CSG kernel (`core/`, `boolean/`, `ops/`, [`sections/`](solid_kernel/sections/README.md), [`relations/`](solid_kernel/relations/README.md), `export/`) | `solid_kernel/kernel.omg`, `solid_kernel/README.md` |
| [`mold/`](mold/) | SDF mold shells, `Fabrica-Pipe` DSL, and surface-conformal molded-plastic relief | `mold/molded_relief.omg`, `mold/mold_shell.omg`, `mold/part_dsl.omg` |
| [`subd/`](subd/) | Creased Catmull-Clark SubD clamshells & offline PIA scan fitting | `subd/subd.omg`, `subd/clamshell_subd.omg`, `subd/subd_shell.omg`, `subd/subd_pia.omg` |
| [`loft/`](loft/) | Lofted/extruded plates, housings, controls, and cutout plates | `loft/loft.omg`, `loft/loft_core.omg`, `loft/sculpt.omg`, `loft/contour_shell.omg` |
| [`mechanics/`](mechanics/) | Assembly hardware (`enclosure/`, `fasteners/`, `structural/`, `cables/`, [`motion/`](mechanics/motion/README.md)) | `mechanics/README.md` |
| [Reference](reference/README.md) and [exchange](cad_ingest/) | Offline comparison, STEP import and FCAD v1/v2 decoding | `reference/ref_diff.omg`, `cad_ingest/cad_asset.omg`, [headless solid export](../platform/headless/solid/README.md) |
| [`tests/`](tests/) | Pure-Omega Psi + native parity test suite (`core/`, `solid_kernel/`, `mold_subd/`, `mechanics/`, `motion/`) | Registered in `build.omg` |
