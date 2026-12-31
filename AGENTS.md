# AGENTS.md — Coding Agent Guide for CathedralOS/Fabrica

`Fabrica` is CathedralOS's pure-Omega hardware CAD, PCB, power/thermal, 3D PBR rendering, and manufacturing verification library.

## 1. Diablo Discoverability Architecture (MANDATORY)
Every directory in `Fabrica` (and every consumer hardware folder) MUST follow strict **Diablo-style discoverability**:
- **Never 30 doors in one room**: A folder must be EITHER:
  1. A small uniform peer group of same-kind `.omg` modules (typically `<= 10` files, e.g., `mechanics/cables/`, `design/audit/`), OR
  2. One entry/dispatcher (`build.omg` / `README.md` or `<domain>.omg`) plus `3–8` clear topic subdirectories.
- **Always know where you are, where you came from, and where you can go**: Every root package folder has a concise `README.md` table mapping its doors, and every subfolder contains only one cohesive family.
- **Delete superseded generations**: When replacing an old CAD/mesh strategy, delete the dead generator rather than leaving 3 competing eras side-by-side in the same folder.
- **Hard module limits**: Every `.omg` file stays **< 1,200 lines**, formatted via `"$OMEGA" source format <paths...>`, zero Python anywhere, and pure core packages (`geometry`, `fabrica_design`, `fabrica_manufacturing`, `fabrica_pcb`, `electrical`, `fabrica_rendering`) stay zero-heap-allocation, `reaches none`, and `wasm32_freestanding`-compatible.

## 2. Package Map (Start Here)
- `source/geometry/` — 8 doors: `core/`, `solid_kernel/`, `mold/` (including `molded_relief.omg`), `subd/`, `loft/`, `mechanics/{enclosure,fasteners,cables}/`, `reference/`, `tests/`. See [source/geometry/README.md](source/geometry/README.md).
- `source/design/` — 4 doors: `assembly/`, `audit/`, `lint/`, `tests/`. See [source/design/README.md](source/design/README.md).
- `source/pcb/` — Multi-layer board layout, DRC, auto-router, netlist binding, Gerber/KiCad export.
- `source/electrical/` — Multi-rail DC power/thermal nodal solver.
- `source/manufacturing/` — 3MF plate export, binary STL/OBJ, analytic STEP AP214, SVG blueprints.
- `source/rendering/` — PBR rasterizer, Metal GPU backend, `pcba_mesh`, `parts_3d`, smooth decals, studio CRT.
- `source/distribution/desktop/` — Shared canonical WebGPU/WebGL2 GPU bridge (`scene3d_mesh_gpu.js`), `studio_host.omg`, `workbench_host.omg`, `fabrica-bundle-html`.
- `source/platform/headless/` — `fabrica-headless` CLI (`ref-stl`, `ref-contours`, `ref-diff`, `fit-subd`, `lint`, `draw`, `step`, `fab-pack`) and `fabrica-mcp` JSON-RPC 2.0 server.

## 3. Hardware CAD & Anti-Fake-Geometry Rules
- **Real Molded Features, Never Smooth Soap Bars + Pasted Discs**:
  - Injection-molded shells have crisp **terraced step lines**, **recessed circular/stadium/octagonal wells**, **annular ring grooves**, **molded 3D relief triangles/letters**, **vent louvers**, **screw tunnels**, and **underside hatches/label pockets**.
  - Use `source/geometry/solid_kernel/` (2-manifold B-Rep / CSG booleans) AND `source/geometry/mold/molded_relief.omg` (`emit_terraced_step_band`, `emit_recessed_circular_well`, `emit_octagonal_stick_gate`, `emit_annular_ring_groove`, `emit_stadium_scoop_well`, `emit_concentric_stick_cap`, `emit_molded_triangle_relief`, `emit_recessed_rect_pocket`) to carve real recessed features with genuine depth and crisp crease normals.
  - NEVER fake recessed stick gates, D-pad dishes, C-button rings, Power/Reset scoops, vents, or ports with flat dark stickers/boxes glued on top of solid walls.
  - NEVER ship decimated runtime `.fmesh` scan blobs and NEVER hide z-fights with O(N²) runtime triangle culling.
- **Single Source of Truth**:
  - Derive 3D PCBAs directly from `pcb::Board` (`pcba_mesh::emit_pcba_from_board`), derive bosses from board holes (`mechanics/fasteners/enclosure_mates.omg`), ground desk-resting hardware with `mechanics/enclosure/desk_ground.omg`, and seal closed shells with stepped internal lips (`mechanics/enclosure/overlap_lip.omg`, `port_shroud.omg`).
- **CW-Perimeter Outward Normal Rule**: When lofting any clockwise XY perimeter rising along `+Z`, orient normals outward via `tv × tu`.
- **Anatomical Visual Audit Over Blind Metrics**: Never declare victory just because numerical lint gates print `PASS`. Always compare top, front, rear, side, exploded, and **underside** renders feature-by-feature against real OEM studio & teardown photography.

## 4. Hardware Release Audit & Performance Gates
- **Gates 1–10 (`design/audit/device_audit.omg`)**: Netlist binding, 0 DRC, 0 opens/shorts, cross-board continuity, PCBA parity, aperture alignment, watertight DFM, post-mesh bore fits, pairwise assembly clearance, and smooth curved normals (`<= 12°` curved dihedral).
- **Gates 11–18 (`design/lint/`)**: Reference envelope & offline `ref-diff`, 0 close & far-zoom z-fights (`zfight_lint.omg`), 0 faceted edges & 0 closed-state interference (`scene_lint.omg`, `scene_interference.omg`), 0 exterior PCB light leaks (`light_leak_lint.omg`), hollow shell + recessed port + silhouette smoothness + decal contact + flush PCB proof (`realism_lint.omg`).
- **Wasm Perf Gate**: `app.boot() < 400 ms` and idle `tick() + paint() < 4.0 ms/frame`.
- **Verification**: `--compare-tests` (Psi + native parity), `--target wasm32_freestanding`, and `MTL_DEBUG_LAYER=1` for GPU changes.
