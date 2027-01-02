# Geometry (`source/geometry/`)

Start with [build.omg](build.omg). The table groups shape authoring, CAD exchange and validation.

| Door | Purpose | Key Entry Points |
| --- | --- | --- |
| [`core/`](core/) | Foundational mesh, normals, sketches, profiles, tessellation | `core/mesh.omg`, `core/normals.omg`, `core/sketch.omg`, `core/tessellate.omg`, `core/solid.omg` |
| [`solid_kernel/`](solid_kernel/) | Unified 2-manifold B-Rep / CSG kernel (`core/`, `boolean/`, `ops/`, [`sections/`](solid_kernel/sections/README.md), [`relations/`](solid_kernel/relations/README.md), `export/`) | `solid_kernel/kernel.omg`, `solid_kernel/README.md` |
| [`mold/`](mold/) | SDF mold shells, `Fabrica-Pipe` DSL, and surface-conformal molded-plastic relief | `mold/molded_relief.omg`, `mold/mold_shell.omg`, `mold/part_dsl.omg` |
| [`subd/`](subd/) | Creased Catmull-Clark SubD clamshells & offline PIA scan fitting | [Pair two surfaces on a common rim](subd/paired.omg), `subd/subd.omg`, `subd/clamshell_subd.omg`, `subd/subd_shell.omg`, `subd/subd_pia.omg` |
| [`loft/`](loft/) | Lofted/extruded plates, housings, controls, and cutout plates | `loft/loft.omg`, [moving strips](#move-a-paired-strip), `loft/loft_core.omg`, `loft/sculpt.omg`, `loft/contour_shell.omg` |
| [`mechanics/`](mechanics/) | Assembly hardware (`enclosure/`, `fasteners/`, `structural/`, `cables/`, [`motion/`](mechanics/motion/README.md)) | `mechanics/README.md` |
| [Reference](reference/README.md) and [exchange](cad_ingest/) | Offline comparison, STEP import and FCAD v1/v2 decoding | `reference/ref_diff.omg`, `cad_ingest/cad_asset.omg`, [headless solid export](../platform/headless/solid/README.md) |
| [`tests/`](tests/) | Pure-Omega Psi + native parity test suite (`core/`, `solid_kernel/`, `mold_subd/`, `mechanics/`, `motion/`) | Registered in `build.omg` |

## Close a fitted subdivision cage

Give [paired.close](subd/paired.omg) one uncreased quad disk with the interior controls first and its boundary in cyclic order at the end. Pass one opposite point in mm for each interior control, in the same order and frame. Both halves share the rim exactly. The new points follow the original vertices. The reverse side reuses the original face order with opposite winding. The output can feed [subd_cage_to_solid](solid_kernel/ops/solid_master.omg).

The operation validates sizes, finite coordinates, connectivity, fan order and boundary adjacency before writing. A disk with a chord between two boundary vertices needs an intermediate interior station to avoid a four-face edge when paired. [Tests](tests/mold_subd/paired_test.omg) cover winding and malformed inputs. Check the evaluated solid for intersections and wall thickness separately. Keep registration and any fit residuals with the product measurements.

## Move a paired strip

Call [extrusion.append_paired_strip](loft/extrusion.omg) with a counterclockwise millimetre perimeter ordered A₀ … Aₘ Bₘ … B₀ and a positive extrusion width. Stations pair Aᵢ with Bᵢ across a formed strip. A caller such as [card_contact.smt_section](mechanics/structural/card_contact.omg) can solve a fresh perimeter at each load. No matching between poses or interpolated shapes is required. Caps and the two end cuts have distinct normals. Long edges are smooth.

The [strip tests](tests/core/strip_test.omg) exercise a reversing bend and rejected contours. With an unchanged station count, each result uses the same local indices and vertex order. For N perimeter points, allow 4N + 8 vertices and 12(N − 1) indices. A crossing, inverted cap cell, internal sharp station, missing pair, overflow or collapse on conversion to f32 rejects the append and leaves both counts unchanged. Revalidate for each pose. This tests the discretized surface. The caller still owns physical loading, clearances and any bounds between samples.
