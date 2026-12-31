# Geometry (`source/geometry/`)

Diablo-style single-level map — **1 entry build file (`build.omg`) + 8 cohesive subdirectories** (zero loose implementation files at root):

| Door | Purpose | Key Entry Points |
| --- | --- | --- |
| [`core/`](core/) | Foundational mesh, normals, sketches, profiles, tessellation | `core/mesh.omg`, `core/normals.omg`, `core/sketch.omg`, `core/tessellate.omg`, `core/solid.omg` |
| [`solid_kernel/`](solid_kernel/) | Unified 2-manifold B-Rep / CSG kernel (`core/`, `boolean/`, `ops/`, `export/`) | `solid_kernel/kernel.omg`, `solid_kernel/README.md` |
| [`mold/`](mold/) | SDF mold shells, `Fabrica-Pipe` DSL, and surface-conformal molded-plastic relief | `mold/molded_relief.omg`, `mold/mold_shell.omg`, `mold/part_dsl.omg` |
| [`subd/`](subd/) | Creased Catmull-Clark SubD clamshells & offline PIA scan fitting | `subd/subd.omg`, `subd/clamshell_subd.omg`, `subd/subd_shell.omg`, `subd/subd_pia.omg` |
| [`loft/`](loft/) | Lofted/extruded plates, housings, controls, and cutout plates | `loft/loft.omg`, `loft/loft_core.omg`, `loft/sculpt.omg`, `loft/contour_shell.omg` |
| [`mechanics/`](mechanics/) | Assembly hardware split into 4 sub-doors (`enclosure/`, `fasteners/`, `structural/`, `cables/`) | `mechanics/README.md` |
| [`reference/`](reference/) | Offline OEM `.stl`/`.3mf`/`.obj` scan inspection & bidirectional diffing | `reference/ref_extract.omg`, `reference/ref_diff.omg` |
| [`tests/`](tests/) | Pure-Omega Psi + native parity test suite (`core/`, `solid_kernel/`, `mold_subd/`, `mechanics/`) | Registered in `build.omg` |
