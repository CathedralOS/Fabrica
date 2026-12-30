# AGENTS.md — Coding Agent Quick-Start for CathedralOS/Fabrica

`Fabrica` is CathedralOS's pure-Omega hardware CAD, PCB, power/thermal, 3D PBR rendering, and manufacturing verification library. See [wiki/architecture/consumer_api.md](wiki/architecture/consumer_api.md) for the full API reference.

## 1. Hard Engineering Constraints
- **Zero Python**: Never write Python scripts, helpers, or tests. Author all CAD, verification, CLI, and MCP logic in pure Omega (`.omg`).
- **Pure Core**: Library packages (`geometry`, `fabrica_design`, `fabrica_manufacturing`, `fabrica_pcb`, `electrical`, `fabrica_rendering`) must stay zero-heap-allocation, `reaches none`, and `wasm32_freestanding`-compatible.
- **File Size & Style**: Keep every `.omg` file **< 1,200 lines** and format before checking in:
  ```sh
  export OMEGA=/Users/zcanann/Documents/Projects/Omega/target/release/omega
  export OMEGA_LIBRARY_ROOT=/Users/zcanann/Documents/Projects/Omega/source/library
  "$OMEGA" source format <paths...>
  ```
- **Single Source of Truth**: Author enclosures and mechanical hardware on the unified guaranteed-2-manifold **Solid Modeling Kernel** (`source/geometry/solid_kernel/`: `Sketch2D -> Extrude/Revolve/Loft/Sweep -> Fillet/Chamfer -> Hollow Shell -> Boolean Union/Subtract -> Parting Split`) so the 3D viewport (`solid_to_loft_mesh`) and exported `.3mf` / `.stl` (`solid_to_stl_bytes`) / analytic STEP AP214 (`solid_step.omg`) come from the EXACT same watertight `Solid`. Derive 3D PCBAs from `pcb::Board` (`pcba_mesh::emit_pcba_from_board`), derive enclosure bosses from board holes (`enclosure_mates::extract_board_mounts` + `emit_pcb_driven_bosses`), and verify every export (`verify_step_ap214`, `verify_svg_blueprint`, `verify_binary_stl`).
- **Hard Ban on Fake Geometry**: NEVER use heightfield-grid decks (terrain ripples), disconnected wall slabs with air cracks, dark flat boxes glued onto solid walls to fake vents/ports, coarse SubD blobs, or runtime `.fmesh` scan blobs. Every shell half MUST be a single watertight 2-manifold solid (`0` open boundary edges, `0` non-manifold edges).

## Finding and extending geometry

Start with the [geometry map](source/geometry/README.md). Keep the public entry point stable and put new generators beside related shapes. Give each module a short route back to its caller. Name dimensions, offsets and indices by role, reuse numeric domains for recurring bounds and register checks in the geometry build plan.

Keep [reference comparisons](source/geometry/ref_diff.omg) separate from [cutout generation](source/geometry/loft/cutouts/). For a new reference metric, reuse the transformed mesh reader and add a matching and a mismatching case to the [reference tests](source/geometry/tests/ref_extract_test.omg).

## 2. `fabrica-mcp` JSON-RPC 2.0 Server Setup
Build the native stdio MCP binary once:
```sh
make OMEGA="$OMEGA" fabrica-mcp   # -> build/fabrica-mcp
make OMEGA="$OMEGA" test-mcp      # verifies all 4 tools end-to-end
```
Register in any MCP client (`stdio`, newline-delimited JSON-RPC 2.0, protocol `2024-11-05`):
```json
{
  "mcpServers": {
    "fabrica": {
      "command": "/Users/zcanann/Documents/Projects/Fabrica/build/fabrica-mcp",
      "args": []
    }
  }
}
```

### The 4 MCP Tools (Persistent Transactional `part_dsl::DslScene`)
| Tool | Arguments | Behavior & Output |
| :--- | :--- | :--- |
| `eval` | `{ "code": string, "strict"?: bool }` | Evaluates `Fabrica-Pipe` script lines in the persistent session. Auto-rolls back on any error/DFM violation and returns a `< 600 B` observation with `; fix:` remediation hints. |
| `inspect` | `{ "target"?: string }` | Returns compact geometry, bore-fit, pairwise contact (`CONTACTS ...`), and Gate 10 visual smoothness (`VISUAL ...`) lint. Omit `target` for live scene, pass a part name, or pass `flashlight\|handheld\|ags_sp\|concert_piano`. |
| `render` | `{ "out": string, "part"?: string, "section_z_mm"?: number }` | Writes a self-verified (`verify_svg_blueprint`) 4-quadrant orthographic + Z-section `.svg` blueprint and returns verified byte count and bbox. |
| `export` | `{ "out": string, "format": "step"\|"3mf"\|"stl"\|"obj"\|"svg"\|"coupon", "part"?: string }` | Exports and self-verifies (`verify_step_ap214` 0 dangling refs, `verify_binary_stl`, `verify_svg_blueprint`, ZIP magic) to disk. For `"coupon"`, `part` selects `fdm\|sla\|mjf`. |

## 3. Compact `Fabrica-Pipe` Reference (`source/geometry/part_dsl.omg`)
All dimensions are in millimetres (`mm`). Comments start with `#`. Never use OpenSCAD `cube()` or dot-method syntax — use pipe `|` chaining:
```text
process("fdm")                                  # fdm | sla | mjf | cnc | injection
w = 80; d = 50; h = 24                          # scalar vars (+, -, *, /)
base  = box(w, d, 4) | fillet(1.5) | move(0, 0, 2) | select(top)
slab  = fillet_slab(30, 20, 6, 1.5) | mirror(x) # mirror preserves outward winding
pin   = cyl(r=3, h=12) | at(10, 0, 4)           # cyl(r, h) or cyl(d=6, h=12)
boss1 = boss(M3, heatset, h=8, ribs=4) | at(-30, -18, 4)   # M1_6..M6; heatset|self_tap|close|free|press|sliding
cb    = cbore(M3, depth=8, axis=vert) | select(hole)       # axis=vert|horiz (FDM teardrop)
cs    = csk(M3, depth=6, axis=vert) | select(top_rim)
wall  = punched_wall(back, w=w, h=h, t=2.5, port=(0, h/2, 16, 10))
lip   = parting_lip(w, d, z=20, wall=2.4, h=2.0, lower)    # lower | upper
snap  = snap_fit(len=14, t=1.6, w=6, barb=1.2) | at(0, 25, 16) # optional: across, mat=abs|petg|pla|pa12
coup  = calib_coupon()                          # 72x28x6 mm Go/No-Go coupon
checkpoint                                      # O(1) snapshot of parts, vars & process
rollback                                        # restore latest checkpoint
```
Semantic selectors for `| select(...)`: `top`, `bottom`, `front`, `back`, `left`, `right`, `vertical`, `bevel`, `hole`, `top_rim`.

## 4. Analytic CAD + Offline Scan Oracle, Multi-Material PBR, Open Vents, PBD Cables & Host Bridge
- **Unified Solid Kernel (`source/geometry/solid_kernel/`) + Offline Scan Oracle (ZERO Runtime Scan Blobs & ZERO Runtime Culling)**:
  - Use 1:1 OEM `.stl`/`.3mf`/`.obj` laser scans strictly **offline** (`ref-stl`, `ref-contours`, `ref-diff --fail-p95 --fail-iou --fail-normal-p95`, and `fit-subd`) to extract exact mm contours and verify both surface distance and 3D surface normals (plus worst-patch XYZ diagnostics).
  - Author watertight, 3D-printable enclosures & controllers on `source/geometry/solid_kernel/` (`sketch2d.omg`, `solid_prims.omg`, `solid_sweep.omg`, `solid_bevel.omg`, `solid_shell.omg`, `boolean3.omg`, `solid_export.omg`, `source/manufacturing/solid_step.omg`) alongside `desk_ground.omg`, `overlap_lip.omg`, `port_shroud.omg`, `screw_well.omg`, and `tessellate.omg`.
  - NEVER ship decimated raw laser-scan blobs at runtime and NEVER hide coplanar z-fights with O(N²) runtime triangle culling (`cull_coplanar_tris_range`). Fix every Gate-13 z-fight (both close-up and far-zoom) at the CAD source so Wasm `app.boot()` stays **< 400 ms** and idle `tick() + paint()` stays **< 4.0 ms/frame** (60 FPS smooth before any ROM is loaded).
- **2-Half Clamshells, Stepped Overlap Lips, Desk Grounding & C² Spline Cables (`source/geometry/`, `source/rendering/`)**:
  - **2-Half Hollow SubD Clamshells**: Author ergonomic controllers & clamshells with `clamshell_subd::emit_subd_clamshell_pair` / `split_clamshell_v_groove` (`0.25–0.30 mm` V-groove parting seam, `0.40 mm` interlocking lip clearance, hollow interior housing a real routed controller `pcb::Board` via `pcba_mesh::emit_pcba_from_board`) + `screw_well::emit_recessed_screw_boss_well` (Phillips & Tri-Wing counterbored rear screw wells).
  - **3-Point Physical Desk Grounding (`desk_ground.omg`)**: Always seat desk-resting controllers via `desk_ground::seat_on_bench_plane` / `seat_loft_on_bench_plane` (`y_min == 0.0`, 3-point stable tripod contact — zero floating or unnaturally tilted controllers) and keep lower shells at `explode_y = 0.0` so exploded assemblies stack upward above the desk.
  - **Stepped Internal Overlap Lips & Per-Jack Bulkhead Collars (`overlap_lip.omg`, `port_shroud.omg`)**: Never rely on edge-to-edge butt joints on shell parting seams, circular disc lids, or battery doors. Use `overlap_lip::emit_shell_overlap_lip` (`>= 1.5 mm` internal skirt), `build_circular_seat_loop_xz`, `build_trapezoid_ledge_loop_xz`, `emit_jack_bulkhead_collar`, `port_shroud::emit_exact_button_well_cutout`, `emit_port_recess_shroud`, and `emit_dark_vent_mesh_baffle` so closed enclosures pass Gate 15 (`pcb_hits == 0`).
  - **Universal X-Ray (`scene3d_mesh_gpu.js`, `mesh_render.omg`, `mesh_shader.omg`)**: Tag EVERY outer console & controller shell wall (including translucent `MAT_GLACIER_SHELL` bodies) with `|prim|::MAT_XRAY` while keeping internal PCBs, shields, optical drives, batteries, and rumble motors opaque (`~MAT_XRAY`); `partitionMeshIndices` automatically ghosts all `MAT_XRAY` triangles cleanly across WebGPU, WebGL2, Metal, and CPU.
  - **80-Station C² Spline Rubber Cables**: Solve bench cables with `cable_harness::solve_cable_c2_spline` + `cable_emit::emit_cable_spline_cm` (clamped Cox-de Boor C² cubic B-spline with locked plug-exit tangents `dot >= 0.99`, `R_min >= 4 * r_wire`, `max_turn_deg <= 6°`, ferrite chokes, breakaway dongles; `emit_cable_solution_cm` & `emit_cable_bundle_rca_cm` automatically resample via C² spline).
- **CW-Perimeter Outward Normal Rule**: When lofting any shell or controller whose 2D perimeter parameter `u` walks clockwise in XY and `v` rises along `+Z`, ALWAYS orient vertex normals outward via **`tv × tu`** (never `tu × tv`, which points inward and turns WebGPU/WebGL2 Fresnel shading frosted/translucent!).
- **Multi-Material Plastic PBR, View-Space Far-Zoom Decal Pull & Cavity Shading (`source/rendering/`, `source/distribution/desktop/`)**:
  - Calibrated plastic finishes synced across CPU (`mesh_render.omg`), Metal (`mesh_shader.omg`), and the canonical WebGPU/WebGL2 bridge (`source/distribution/desktop/scene3d_mesh_gpu.js`): `MAT_MATTE_TEXTURED_ABS` (bead-blasted charcoal roughness ~0.74, ZERO wet clearcoat), `MAT_SATIN_ABS` (~0.46), `MAT_SEMI_GLOSS_TRIM` (~0.20 glossy badges/buttons), `MAT_METALLIC_PAINT` (~0.30 metallic lacquer), smooth cavity direct-light attenuation (`cavity_vis = smoothstep(0.25, 0.72, ao)`), and `META_DECAL_BIT` (`MAT_FLAG_DECAL_BIASED`) using ray-aligned view-distance-adaptive decal pull (`0.12 mm` close -> `0.65 mm` at `120 cm` far zoom, strictly `< 1.2 mm` thin covers) plus hardware slope-scaled depth bias (`depthBias: -1, depthBiasSlopeScale: -1.5` / `gl.polygonOffset(-1.5, -1.0)`).
- **Smooth Connectors & Analytic STEP**: `parts_connectors_3d.omg` renders 36–48 side smooth circular collars (48-side Neutrik XLR, 40-side 1/4" & 3.5 mm TRS / MIDI DIN5, 36-side RCA / DC barrel); `step_ap214.omg` supports analytic `TOROIDAL_SURFACE` fillet rings (`add_fillet_ring`, `toroidal_surface_count`).
- **Shared Workbench Hosting (`source/distribution/desktop/`)**: `scene3d_mesh_gpu.js` (single canonical WebGPU/WebGL2 3D mesh PBR bridge consumed directly by external repos so consumers stay 100% pure Omega), `workbench_host.omg`, and `bundle_html_lib.omg` / `fabrica-bundle-html`.

## 5. Headless CLI Quick Reference (`fabrica-headless` & `fabrica-bundle-html`)
Build with `make OMEGA="$OMEGA" fabrica-headless fabrica-bundle-html`:
```sh
build/fabrica-headless ref-stl       <scan.stl|3mf|obj>
build/fabrica-headless ref-contours  <scan.stl|3mf|obj> [x|y|z] [n] [--omega]
build/fabrica-headless ref-diff      <gen.stl|3mf> <ref.stl|obj> [--align-axes] [--fail-p95 <mm>] [--fail-iou <f>] [--fail-normal-p95 <deg>]
build/fabrica-headless fit-subd      <cage.omg> <scan.stl|obj> <out.omg> [--iters <n>] [--levels <1|2>]
build/fabrica-headless compare-sheet <before.png> <after.png> <ref.png> <out.png> [title]
build/fabrica-headless lint          <flashlight|handheld|ags_sp|concert_piano|part.fpart>  # includes VISUAL ...
build/fabrica-headless draw          <flashlight|handheld|ags_sp|concert_piano|part.fpart> <out.svg>
build/fabrica-headless step          <flashlight|handheld|ags_sp|concert_piano|part.fpart> <out.step>
build/fabrica-headless coupon        [fdm|sla|mjf] <out.3mf>
build/fabrica-headless fab-pack      <flashlight|handheld|cartridge|ags_sp> <out.zip>
build/fabrica-headless dfm-check     <flashlight|handheld|ags_sp>
build/fabrica-headless auto-route    ags_sp <out.kicad_pcb>
build/fabrica-headless interconnect-check
build/fabrica-bundle-html source/distribution/desktop/wasm.html.in <app.wasm> <out.html> "<Title>"
```

## 6. 15-Gate Hardware Release Audit Checklist (`device_audit.omg`, `zfight_lint.omg`, `scene_lint.omg`, `light_leak_lint.omg`)
Every shippable hardware assembly must pass Gates 1–10 (`device_audit::run_10gate_device_audit`), Reference Parity (Gates 11–12), and Full-Scene Visual, Smoothness, Interference & Light-Leak Gates 13–15:
1. **`audit_netlist_ok`** — `.fab` / `SchematicSpec` → `pcb::Board` parity (0 missing ICs/pins, 0 phantom nets).
2. **`audit_drc_ok`** — Exact integer-geometry PCB DRC (0 clearance/trace/drill violations).
3. **`audit_connectivity_ok`** — Exact copper continuity (0 opens, 0 shorts across all layers/planes).
4. **`audit_interconnect_ok`** — Cross-board connector pin mating & voltage-domain compatibility.
5. **`audit_pcba_parity_ok`** — 1:1 PCB footprint ↔ 3D placed IC body parity (≤ 250 µm, 0 phantom bodies).
6. **`audit_apertures_ok`** — Board-edge connector ↔ shell aperture alignment (≤ 500 µm offset, ≥ 400 µm clearance).
7. **`audit_dfm_ok`** — Watertight 2-manifold shell, build-plate fit, min wall thickness, and overhang DFM.
8. **`audit_bore_fits_ok`** — Independent post-mesh boss bore ID & wall measurement (`fit_verify::verify_boss_fits`) + PCB-driven boss/keep-out/Z-clearance mates (`enclosure_mates::emit_pcb_driven_bosses`).
9. **`audit_assembly_ok`** — Zero unintended pairwise 3D assembly interference across operating sweeps (`fit_verify::check_assembly_contacts`) + feasible straight/tilted insertion path (`fit_verify::verify_insertion_path`).
10. **`audit_visual_ok`** — Gate 10 `LintProfile::Visual` (`visual_lint::visual_profile_strict()`): 0 open boundary seam holes, 0 non-manifold edges, 0 faceted curve edges (≤ 12° curved dihedral step, ≥ 32–36+ effective cylinder sides; emits compact `VISUAL ...` summary).
11. **`audit_reference_ok`** — Gate 11 `HardwareReferenceSpec` (`reference_spec.omg`): outer caliper envelope & key feature coordinate parity plus zero internal PCB/shield bleed-through.
12. **`audit_ref_diff_ok`** — Gate 12 `ref-diff` (`ref_diff.omg`): bidirectional point-to-triangle surface distance (median / p95 / max mm) and 3-axis orthographic silhouette IoU against 1:1 OEM `.stl`/`.obj` scans, paired with mandatory `[BEFORE | AFTER | REAL]` visual audit via `compare-sheet`.
13. **`zfight_lint` (Gate 13 — Close & Far-Zoom)** — Spatial-hash coplanar overlap detector (`source/design/zfight_lint.omg`, `check_scene_far_zoom_zfight_buffers`) across the entire assembled scene at BOTH close-up and `z_view = 100 cm` far zoom (`zfights=0`, `far_zoom_zfights=0`; fix every hit at the CAD source, NEVER via runtime culling).
14. **`scene_lint` & `scene_interference` (Strict Gate 14)** — Hard-failing curved smoothness (`strict_smoothness_profile_cm()`, `assert_gate14_strict`, `faceted_edges == 0`, curved dihedral `<= 12°`), polar-pinch detector (`pinch_tris == 0`), part/console/CRT clearance enforcement (`clearance_violations == 0`), and full closed-state pairwise interference (`scene_interference::check_closed_state_interference`: controller-vs-console `>= 20 mm`, 0 cartridge/lid/trigger overlap), paired with hard **`app.boot() < 400 ms`** and **idle `tick() + paint() < 4.0 ms/frame`** Node V8 Wasm performance budgets.
15. **`light_leak_lint` (Gate 15 — Exterior PCB Light-Leak Raycast)** — Casts grazing exterior rays across all closed shell parting seams, battery doors, disc lids, vents, and rear/side port bezels (`source/design/light_leak_lint.omg::check_scene_pcb_light_leaks_cm_buffers`); hard-fails if ANY exterior ray hits an internal PCB (`pcb_hits == 0`).

## 7. Key Verification Targets
```sh
make OMEGA="$OMEGA" test-concert-piano concert-piano-html concert-piano-desktop
make OMEGA="$OMEGA" test-headless test-mcp test-bundle-html
make OMEGA="$OMEGA" check-format
```
