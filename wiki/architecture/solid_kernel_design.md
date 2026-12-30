# Fabrica Unified Manifold Solid Modeling Kernel (`source/geometry/solid_kernel/`)

> **Design Basis**: Direct source-level synthesis of three proven open-source CAD kernels studied in `/tmp/cad_study/`:
> - **`elalish/manifold`** (`src/boolean3.cpp`, `src/boolean_result.cpp`, `src/collider.h`, `src/polygon.cpp`, `src/edge_op.cpp`): symbolic-perturbation `Boolean3`, Karras 2012 Morton BVH, exact-predicate 2D triangulation, guaranteed 2-manifold topology by construction.
> - **`wrong-nebula/sculta`** (`sculta-kernel/src/shell.rs`, `bevel.rs`, `loft.rs`, `sweep.rs`, `selector.rs`, `mcp`): CAD shelling/solidify, sector-based polyhedral fillet/chamfer with G1 conic rails & Bézier tri-patches, monotonic `op_id` seam selection, semantic face/edge selectors, compact LLM/MCP observation loop.
> - **`muni-works/vcad`** (`vcad-kernel-geom`, `vcad-kernel-shell`, `vcad-kernel-tessellate/src/creased_normals.rs`, `vcad-kernel-step`): closed analytic `SurfaceSpec` metadata (`Plane | Cylinder | Cone | Sphere | Torus`), open-face `target = 0.0` offset corner solver, planar-isolated creased normal shading (preventing curved fillets from bending flat button decks), and split-semicircle STEP AP214 export.

---

## 1. Why This Kernel Exists (Retiring the Band-Aid Era)

An audit of `Fabrica/source/geometry/` found **72 files (~46,128 LOC)** fragmented across **7 incompatible geometry types** (`TriMesh`, `LoftVertex`, `SubdCage`, `SdfProgram`, `ContourSlice`, `PartDsl`, `FMesh`) with three critical flaws:

1. **Hard 512-vertex / 1,024-triangle ceiling** in `mesh.omg`, `part_dsl.omg`, and `step_ap214.omg`, forcing voxel SDF operations in `part_dsl.omg` onto an `8×8×8` grid.
2. **Zero general 2-manifold 3D booleans (`Union / Subtract / Intersect`), hollowing (`Shell`), or parting splits (`Split`)**: consumers worked around missing booleans with heightfield-grid decks (terrain ripples near vents), disconnected stacked slabs with `0.3–0.5 mm` air cracks (PCB light leaks), dark boxes pasted onto solid walls (fake vents/ports), and coarse 64-vertex SubD blobs (melted flat decks).
3. **Untagged shading & disconnected export paths**: `normals.omg` smoothed purely by position proximity and cosine angle, allowing curved cheeks to bend adjacent planar button decks; 3MF/STEP export could not directly consume arbitrary hollow CAD solids.

`source/geometry/solid_kernel/` replaces those workarounds with **ONE unified, double-precision (`f64` mm), zero-heap-allocation (`reaches none`), `wasm32_freestanding`-compatible 2-manifold solid modeling kernel** where the exact same `Solid` exported to `.3mf` / `.stl` / `.step` drives the 3D viewport.

---

## 2. Core Data Structure: SoA Halfedge `Solid` with B-Rep Surface Metadata

Rather than variable-length B-Rep polygon loops (which require ~10k LOC of fragile analytic SSI marching) or raw unattributed triangle soup (which loses planar flatness and analytic STEP surfaces), `Solid` uses **`manifold`'s flat Structure-of-Arrays (SoA) halfedge triangle topology** enriched with **`vcad`'s analytic `SurfaceSpec` table** and **`sculta`'s semantic CAD metadata**:

```text
SolidBuf (caller-owned or Arena-backed slices — ZERO 512-vert cap, ZERO heap alloc):
  vert_pos[0..vcount]:    Vec3  (f64 mm — exact double precision)
  he_start[0..3*tcount]:  i32   (start vertex of halfedge h; Tri(h)=h/3, Next(h), End(h)=he_start[Next(h)])
  he_pair[0..3*tcount]:   i32   (twin halfedge across shared edge; -1 forbidden on valid closed 2-manifold)
  face_normal[0..tcount]: Vec3  (unit outward normal)

  // Per-triangle B-Rep CAD metadata (16 bytes/tri, preserved through all Booleans & Splits):
  face_group[0..tcount]:  u32   (logical B-Rep face ID — keeps flat planar caps dead flat during bevel & shading)
  face_op_id[0..tcount]:  u32   (monotonic operation ID — enables O(E) `EDGE_SEAM` selection: op0 == max_op != op1)
  face_tags[0..tcount]:   u32   (bitmask: TOP|BOTTOM|FRONT|BACK|LEFT|RIGHT|SIDE|BEVEL|BEVEL_CORNER|CAVITY|RIM|OUTER|CAP|PARTING)
  face_surf_id[0..tcount]:u16   (index into surfaces[]; 0 = SURF_FREEFORM / inferred plane)
  face_mat_id[0..tcount]: u16   (material / finish / part-color ID)

  // Analytic surface table (for lossless STEP AP214 & exact analytic normals):
  surfaces[0..scount]:    SurfaceSpec { kind: PLANE|CYLINDER|CONE|SPHERE|TORUS|FREEFORM, origin, axis, ref_dir, p0, p1 }
```

### Mandatory Topological Invariants (`verify_2manifold`)
Every solid constructor and operator (`extrude`, `revolve`, `loft`, `sweep`, `union`, `subtract`, `intersect`, `shell`, `split`, `fillet`, `chamfer`) MUST satisfy:
- `open_edges == 0` (every halfedge has `he_pair[h] >= 0`)
- `non_manifold_edges == 0` (every undirected edge `(u, v)` appears exactly once forward and once reverse; `he_pair[he_pair[h]] == h`)
- `degenerate_tris == 0` (no repeated vertex indices in a triangle)
- `signed_volume_mm3 > 0.0` (strictly outward CCW winding)
- `euler_chi = V - E + F` reported (`2` for genus-0 closed shells; `2 - 2g` for genus-`g` shells with through-holes)

---

## 3. Module Architecture (`Fabrica/source/geometry/solid_kernel/`)

Every `.omg` file is strictly `< 1,200` lines, `reaches none`, formatted with `$OMEGA source format`, and verified with `--compare-tests` (Psi + native parity) and `wasm32_freestanding`:

| Module | Responsibility | Key Algorithms / Source Lineage |
| :--- | :--- | :--- |
| `types.omg` | `Vec3`, `Frame3`, `Aabb3`, `SurfaceSpec`, `FaceTag` bitmasks, `SolidCounts`, `SolidVerifyReport`, `KernelError` | Pure `f64` mm vector/frame math + `vcad` `SurfaceSpec` |
| `solid_core.omg` | `Solid` slice-backed container, vertex welding, `build_halfedge_pairs`, `verify_2manifold`, signed volume, AABB, transforms, `merge_coplanar_face_groups` | `manifold` SoA halfedge layout (`Tri`, `Next`, `Prev`, `End`, `IsForward`, vertex orbit) |
| `collider.omg` | Karras 2012 binary radix BVH on 30-bit Morton-sorted triangle centroids (`f64` AABBs, stack-only `stack[64]` traversal, `2 * tol` query padding) | `manifold/src/collider.h` |
| `sketch2d.omg` | `Sketch2D` (`Line`, tangent `Arc`, cubic `Bezier`, 2D corner fillets, 2D inward/outward offset with self-intersection trimming, CCW canonicalization, chordal sampling) | `sculta` + `vcad` `SketchProfile` |
| `solid_prims.omg` | `make_box`, `make_cylinder`, `make_cone`, `make_sphere`, `make_rounded_box`, `extrude_sketch`, `revolve_sketch`, `loft_sketches` (flat-to-curved preservation + flatness-checked quads), `sweep_sketch` (Rotation-Minimizing Frames + fixed-up) | `vcad` analytic tagging + `sculta` `loft.rs`/`sweep.rs` |
| `selectors.omg` | `FaceSelector` (`TOP/BOTTOM/FRONT/BACK/LEFT/RIGHT/SIDE/TAG/OP/GROUP/Z_BAND`) & `EdgeSelector` (`ALL/SHARP/VERTICAL/TOP_RIM/BOTTOM_RIM/OUTER_RIM/SEAM/BETWEEN_TAGS`) | `sculta/src/selector.rs` |
| `exact_tri2d.omg` | Stack-only Shewchuk `ExactSum[16]` arithmetic (`TwoSum`, `TwoProd`, `ExactCCW`) + monotone-polygon sweep-line triangulator for boolean cut faces | `manifold/src/polygon.cpp` |
| `boolean3.omg` | `Displacements`, virtual `Moved`, `Shadows` (strict `(movedP-p) < (movedQ-q)` tie rule), `Apart` SAT (`1e-14*size^3` guard), `Shadow01 -> Kernel11/02/12`, Union-Find `Winding03` | `manifold/src/boolean3.cpp` |
| `boolean_result.omg` | `PairUp` edge matching, `GetAxisAlignedProjection`, `AssembleHalfedgeLoops`, `TriRef` metadata inheritance (`face_group`, `face_surf_id`, `face_tags`, `face_mat_id`, new `op_id`), `SplitPinchedVerts -> DedupeEdges -> RemoveDegenerates` | `manifold/src/boolean_result.cpp` + `edge_op.cpp` |
| `solid_shell.omg` | `solid_shell(outer, wall_mm, open_mask)`: Tier 1 exact Z-prism 2D offset + `solid_subtract`; Tier 2 general 3D solidify using open-face `target=0` corner offset + angle-weighted pseudonormals (`[1.0, 2.2]` miter) + edge/normal inversion guards; `solid_split` (parting plane / stepped surface via exact half-space boolean) | `sculta/src/shell.rs` + `vcad-kernel-shell` |
| `solid_bevel.omg` | `solid_chamfer_edges` & `solid_fillet_edges`: sector-based halfedge-orbit beveling keeping unselected coplanar face triangles WELDED (flat decks stay dead flat!), 16-step area-bisection global clamp, G1 rational conic rails, rational quadratic Bézier tri-patches at `>=3`-edge corners | `sculta/src/bevel.rs` |
| `solid_export.omg` | Zero-copy emission from `Solid`: (1) `solid_to_mesh_scene` with `vcad` planar-isolated creased normals & analytic surface normals, (2) `solid_to_3mf` & `solid_to_stl`, (3) `solid_to_step_ap214` (`PLANE/CYLINDER/CONE/SPHERE/TORUS` + split-semicircle `CIRCLE` arcs) | `vcad` `creased_normals.rs` + `step/writer.rs` |
| `kernel.omg` | Public discoverability entry point re-exporting the unified `Solid` API | Fabrica discoverability standard |

---

## 4. Upgraded 3D `ref-diff` Anti-Blob Proof Gate

Previously, `ref_diff.omg` only checked bidirectional point distance and 3-axis 2D silhouettes, allowing a smooth "deflated-balloon / Spore" mesh to hit `IoU >= 0.92` even when flat planar button decks were completely melted into domes.

We upgrade `source/geometry/ref_diff.omg` (`RefDiffReport` + `fabrica-headless ref-diff`) to compute:
- **3D surface distance** (`median_mm`, `p95_mm`, `max_mm`)
- **Local surface-normal angular error** (`normal_med_deg`, `normal_p95_deg`) — measuring the angle `acos(|dot(n_gen, n_ref)|)` at each matched surface sample so melted flat decks or deformed shoulders immediately fail even when silhouette IoU passes!
- **Regional worst-patch diagnostics** (`worst_patch_x/y/z_mm`, `worst_patch_err_mm`, `worst_patch_normal_deg`) — pinpointing the exact XYZ coordinates on the shell where geometry or curvature diverges most from the OEM scan.

---

## 5. Tech-Debt Retirement & Consolidation Plan (Phase 1D)

Verified by full import analysis across both `CathedralOS/Fabrica` and all 12 consoles in `CathedralOS/Nostalgia`:

### Safe to Retire / Relocate in Phase 1D (~6,563 LOC removed from `source/geometry/`)
1. **DELETE `source/geometry/sdf_solid.omg` (1,159 L)** & **`source/geometry/sdf_clamshell.omg` (1,092 L)** — 0 Nostalgia consumers; rewire `part_dsl.omg` and `visual_lint_test.omg` onto `solid_kernel/`.
2. **DELETE `source/geometry/fmesh.omg` (1,118 L)** & **`source/geometry/scan_remesh.omg` (1,192 L)** — 0 Nostalgia consumers; superseded by offline `ref_extract`/`ref_diff` (runtime `.fmesh` scan blobs banned per `AGENTS.md` §4). Remove dead `fmesh_emit.omg` and `scan_import.omg` CLI wiring.
3. **RELOCATE `source/geometry/subd_fit.omg` (1,173 L)** & **`source/geometry/subd_fit_io.omg` (829 L)** — 0 Nostalgia code imports; move out of runtime `source/geometry/` into offline tooling (`source/platform/headless/`) or retire once superseded by `solid_kernel/`.
4. **UPGRADE `source/geometry/part_dsl.omg`** & **`fabrica-mcp`** — replace `TriMesh` (512-vert cap) + `8×8×8` SDF voxel fallback with `solid_kernel/` (`extrude | revolve | loft | sweep | fillet | chamfer | shell | union | subtract | intersect | split`), keeping existing `Fabrica-Pipe` script verbs compatible while adding full solid-kernel commands.
5. **UPGRADE `source/geometry/normals.omg`** — expose planar-isolated normal helper backed by `solid_kernel/solid_export.omg` while keeping legacy signature intact for existing consoles.

### Retained Until Consoles Migrate (Zero Breakage to Other 11 Consoles)
Keep `loft*.omg`, `clamshell_subd.omg`, `screw_well.omg`, `subd.omg`, `contour_shell.omg`, `overlap_lip.omg`, `port_shroud.omg`, `desk_ground.omg`, `hinge.omg`, `solid.omg`, `mesh.omg`, `sketch.omg`, `fit*.omg`, `fasteners_cad.omg`, `enclosure_mates.omg`, `aperture.omg`, `dfm_print.omg`, `cable_*.omg`, `ref_*.omg`, `statics.omg`, `structural.omg` intact so all non-N64 consoles in `Nostalgia` remain 100% green while N64 proves the new kernel end-to-end.
