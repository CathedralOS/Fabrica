# Fabrica Consumer API Reference

[Home](../../README.md) · [Repository architecture](repository_layout.md) · [Physical projects](projects.md)

This document is the canonical API reference for external hardware repositories consuming `CathedralOS/Fabrica` — from handheld consoles (`CathedralOS/Atlantis`: Game Boy DMG-01, AGB-001, folding AGS-101) to meter-scale multi-board studio instruments and cantilevered display assemblies (e.g., 88-key DIN 8996 concert digital pianos with tilting panoramic OLED monitors).

Every core Fabrica library package is pure Omega with **zero heap allocation**, **zero external dependencies**, and deterministic `reaches none` verification so the exact same models run on native macOS/Linux, `wasm32_freestanding` browser builds, and headless CI verifiers.

---

## 1. Package Discoverability Table

| Package (`build.omg` name) | Path | Primary Entry Points | Responsibilities | `wasm32_freestanding` & `reaches none` |
| :--- | :--- | :--- | :--- | :--- |
| `geometry` | `source/geometry/` | `tessellate.omg`, `subd.omg`, `subd_fit.omg`, `desk_ground.omg`, `overlap_lip.omg`, `clamshell_subd.omg`, `port_shroud.omg`, `screw_well.omg`, `cable_harness.omg`, `sdf_solid.omg`, `sculpt.omg`, `aperture.omg`, `fits.omg`, `fasteners_cad.omg`, `enclosure_mates.omg`, `part_dsl.omg`, `profiles.omg`, `loft.omg`, `hinge.omg`, `normals.omg`, `dfm_print.omg`, `structural.omg`, `statics.omg` | Curvature-adaptive chordal tessellator, creased Catmull-Clark SubD & offline Scan-to-SubD fitter (`subd_fit.omg`), 3-point physical desk grounding solver (`desk_ground.omg`), stepped internal shell overlap lips & per-jack bulkhead collars (`overlap_lip.omg`), 2-half V-groove clamshells, watertight 5-sided port shrouds & dark vent baffles, 80-station C² spline rubber cables, smooth-Boolean SDFs, process-aware hole fits, ISO M1.6–M6 bosses, `Fabrica-Pipe` DSL, and 3D statics. | Yes (`reaches none`, zero alloc) |
| `fabrica_design` | `source/design/` | `device_audit.omg`, `visual_lint.omg`, `zfight_lint.omg`, `scene_lint.omg`, `scene_interference.omg`, `light_leak_lint.omg`, `fit_verify.omg`, `assembly.omg`, `constraints.omg`, `socket.omg` | Unified **15-gate** hardware release audit: Gates 1–10 (`run_10gate_device_audit`), Gates 11–12 (`HardwareReferenceSpec` + `ref-diff`), Gate 13 (`zfight_lint` close + far-zoom `z_view = 100 cm`), Strict Gate 14 (`strict_smoothness_profile_cm()` `faceted_edges == 0` + `scene_interference::check_closed_state_interference`), and Gate 15 (`light_leak_lint::check_scene_pcb_light_leaks_cm_buffers` `pcb_hits == 0`). | Yes (`reaches none`, zero alloc) |
| `fabrica_manufacturing` | `source/manufacturing/` | `step_ap214.omg`, `svg_blueprint.omg`, `plate_3mf.omg`, `three_mf.omg`, `stl.omg`, `obj.omg`, `fab_pack.omg`, `zip32.omg`, `crc32.omg` | ISO 10303-21 **STEP AP214** analytic plate (`CYLINDRICAL_SURFACE`/`TOROIDAL_SURFACE`/`PLANE`, `add_fillet_ring`, `toroidal_surface_count`) & `TriMesh` `MANIFOLD_SOLID_BREP` exporter + 2-pass zero-dangling-ref validator, dimensioned 4-quadrant orthographic + cross-section & PCB-to-enclosure **SVG blueprint** exporter + structural validator, multi-part auto-nested `.3mf` build plates, IEEE-754 binary `.stl` (+ `verify_binary_stl`), Wavefront `.obj`, and 11-file (2L) / 13-file (4L) JLCPCB/PCBWay `gerbers.zip` packager. | Yes (`reaches none`, zero alloc) |
| `fabrica_pcb` | `source/pcb/` | `netlist_bind.omg`, `board.omg`, `packages.omg`, `router.omg`, `interconnect.omg`, `drc.omg`, `connectivity.omg`, `gerber.omg`, `gerber_verify.omg`, `kicad.omg`, `silk_font.omg`, `layouts.omg`, `concert_boards.omg` | `.fab` / `circuit::Circuit` → `pcb::Board` netlist compiler & 6-category verifier, 2L/4L PCB model (`In1.Cu`/`In2.Cu` `CopperZone` planes), 26 JEDEC/IPC-7351 packages, MST + Lee auto-router, cross-board connector verifier, DRC, connectivity, Gerber X2 / Excellon emitter + self-verifier, KiCad 8 codec, handheld & concert reference PCBs. | Yes (`reaches none`, zero alloc) |
| `electrical` | `source/electrical/` | `power_tree.omg`, `concert_power.omg`, `dc_solver.omg`, `network.omg`, `contacts.omg` | Multi-rail DC/DC & LDO power tree solver (`SRC_AA_2X`/`4X`, `SRC_LIION_1S`, `SRC_USB_5V`, `SRC_STUDIO_24V`; `TOPO_BUCK`/`BOOST`/`INVERTING`/`LDO`/`LED_DRIVER`) with junction thermal estimation ($T_j$), runtime, brownout flags, and 6-rail isolated studio/OLED power model. | Yes (`reaches none`, zero alloc) |
| `fabrica_rendering` | `source/rendering/` | `pcba_mesh.omg`, `parts_3d.omg`, `parts_connectors_3d.omg`, `mesh_packet.omg`, `kinematics.omg`, `mesh_scene.omg`, `mesh_render.omg`, `pcb_texture.omg`, `primitives.omg`, `math3d.omg` | Procedural `pcb::Board` → 3D populated PCBA generator (`emit_pcba_from_board`), standardized 3D IC/passive/connector parts library with **36–48 side smooth circular collars** (48-side Neutrik XLR, 40-side 1/4" & 3.5 mm TRS, 40-side MIDI DIN5, 36-side RCA & DC barrel, plus QFP/BGA/DIP/SOIC, electrolytics, TO-220 heatsinks, USB-B/C, HDMI, DP, TOSLINK, IEC C14 + mains rocker, Multi-Out, 7-pin Nintendo ports, cart slots), binary GPU PBR contract (`MeshVertex` 40 B w/ crevice AO bits `24..31`, `PartMatrix[128]` 10,240 B, `MeshUniforms` 320 B, `480×270` 16:9 display support), 128-part `mat4` kinematics, micro-grain ABS / brushed metal / satin wood / anti-glare OLED shaders, live RGBA8 3D PCB baker. | Yes (`reaches none`, zero alloc) |
| `fabrica_rendering_gpu` | `source/rendering/gpu/` | `mesh_pass.omg`, `mesh_shader.omg` | Native Metal 2-pass renderer over `CathedralOS/Gpu`: Pass 1 `1024×1024` shadow map (`render_shadow_pass`, `PartMatrix[128]`), Pass 2 `4× MSAA` Retina resolve, scale-adaptive PCF 3×3 contact shadows, Display Optics (`IPS`/`AGB`/`DMG`/`OLED`), 2D UI overlay. | Native macOS Metal (`ForeignCodeExecution`) |
| `fabrica_headless` | `source/platform/headless/` | `studio_cli.omg`, `commands.omg`, `commands_cad.omg`, `mcp_server.omg`, `mcp_json.omg`, `devices.omg`, `json.omg`, `png.omg`, `report.omg`, `snapshot.omg`, `verify_outputs.omg` | Library helpers (`png.omg`, `json.omg`, `report.omg`, `snapshot.omg`, `mcp_json.omg` are `reaches none`), standalone `fabrica-headless` CLI (`studio_build.omg`) with `lint`/`draw`/`step`/`coupon` + DFM/auto-route/interconnect/STL/OBJ/fab-pack, and standalone stdio JSON-RPC 2.0 `fabrica-mcp` server (`mcp_build.omg`) exposing `eval`/`inspect`/`render`/`export`. | Library: Yes (`reaches none`); CLI & MCP binaries: Native host |
| `fabrica_inspector` | `source/distribution/desktop/` | `workbench_host.omg`, `bundle_html_lib.omg`, `bundle_html_cli.omg`, `chrome.omg`, `pcb_view.omg`, `cart_bus_view.omg`, `fit_view.omg`, `trace_view.omg`, `wasm.html.in`, `studio_host.omg` | Shared `CathedralOS/Nostalgia` workbench hosting layer: viewport/HiDPI/GPU-backend/drag/zoom/hotkey/export/generation helpers (`workbench_host.omg`), pure-Omega RFC 4648 Base64 offline HTML bundler (`bundle_html_lib.omg` + native `build/fabrica-bundle-html` CLI), reusable workbench UI chrome, 2D PCB viewer, cartridge bus inspector, turning/clamshell fit view, logic waveform analyzer, studio camera host (`studio_host.omg`), and zero-dependency WebGPU / WebGL 2 / Canvas browser template (`wasm.html.in`). | `workbench_host.omg`, `bundle_html_lib.omg`, UI views: Yes (`reaches none`); `bundle_html_cli.omg`: Native host |

---

## 2. Binary GPU Packet Layouts & Browser Wasm Contract

All binary structs in `{fabrica_rendering}/mesh_packet.omg` are naturally 4-byte / 16-byte aligned with **zero hidden padding** across Omega, Metal (MSL), WebGPU (WGSL), and WebGL 2 (GLSL ES 3.00).

### `MeshVertex` — 40 bytes (`10 × u32`)

| Byte Offset | Words | Field | Type | Description |
| :--- | :--- | :--- | :--- | :--- |
| `0..11` | `0..2` | `px, py, pz` | `3 × f32` | Local-space position in centimetres (`1.0 = 10 mm`). |
| `12..23` | `3..5` | `nx, ny, nz` | `3 × f32` | Unit surface normal. |
| `24..31` | `6..7` | `u, v` | `2 × f32` | Texture coordinates (`[0, 1]`, top-left `(0, 0)` for LCD & PCB textures). |
| `32..35` | `8` | `color_rgba` | `u32` | Little-endian RGBA8 (`R \| G<<8 \| B<<16 \| A<<24`); for opaque meshes `A` carries baked vertex AO. |
| `36..39` | `9` | `meta` | `u32` | Packed `part_id:8 \| (mat_flags:16 << 8) \| (ao_or_group:8 << 24)`. Values `0..15` decode to `ao = 1.0` (backward-compatible with legacy `group_id`); values `16..255` (written by `meta_with_ao` / `mesh_scene::apply_box_crevice_ao`) decode to per-vertex crevice ambient occlusion `ao = byte / 255.0` across Metal, WebGPU, WebGL 2, and CPU. |

Material flags (`{fabrica_rendering}/primitives.omg`): `MAT_MATTE / MAT_WOOD_SATIN (1)`, `MAT_METAL (2)`, `MAT_PCB_MASK (4)`, `MAT_COPPER (8)`, `MAT_GLASS (16)`, `MAT_EMISSIVE (32)`, `MAT_SCREEN (64)`, `MAT_CUTAWAY (128)`, `MAT_XRAY (256)`, `MAT_ABS_PLASTIC (512)`, `MAT_GLACIER_SHELL (1024)`, `MAT_RUBBER (2048)`, `MAT_GOLD_ENIG (4096)`, `MAT_EPOXY_IC (8192)`, `MAT_BRUSHED_METAL (16384)`, `MAT_PCB_TEXTURED (32768)`. When `MAT_WOOD_SATIN (1u32)` is set without metal/glass/ABS/PCB/IC/rubber bits, Metal, WebGPU, WebGL 2, and CPU shaders evaluate 3D world-space procedural satin wood grain (roughness `0.42`) with a soft clearcoat specular lobe.

### `PartMatrix[128]` — 80 bytes/part (`MAX_MESH_PARTS = 128` → `10,240 bytes` / `2,560 × u32`)

| Byte Offset | Words | Field | Type | Description |
| :--- | :--- | :--- | :--- | :--- |
| `0..63` | `0..15` | `model` | `[f32; 16]` | Column-major 4×4 world transform matrix (`col0=0..3, col1=4..7, col2=8..11, col3=12..15`) solved by `{fabrica_rendering}/kinematics.omg::solve_kinematics` (depth ≤ 8, cycle-safe). |
| `64..79` | `16..19` | `flags_pad` | `[u32; 4]` | `[state_flags, parent_part, 0, 0]` where `state_flags` is a bitmask of `PART_STATE_HIDDEN (1)`, `PART_STATE_EMISSIVE (2)`, `PART_STATE_HIGHLIGHT (4)`, `PART_STATE_TRANSLUCENT (8)`. |

- **Total buffer size**: `MAX_MESH_PARTS = 128`, `PART_MATRIX_WORDS = 20`, `MESH_PARTS_WORDS = ALL_PART_MATRICES_WORDS = 2,560` (`10,240 bytes`).
- **Backend bindings**: Metal `device const PartMatrix* parts` (`10,240 B`), WebGPU `storage` buffer (`10,240 B`), and **WebGL 2 UBO `vec4 u_parts[640]`** (`128 × 5 vec4 = 640 vec4`, `10,240 B`, indexed as `(part_id & 127u) * 5u`).

### `MeshUniforms` — 320 bytes (`80 × u32` = `20 × vec4`)

| Byte Offset | Words | Field | Type | Description |
| :--- | :--- | :--- | :--- | :--- |
| `0..15` | `0..3` | `magic, version, flags, cut_axis` | `4 × u32` | `magic = 0x464D5348` (`"FMSH"`, `0` disables 3D pass in 2D views); `version = 2`; `flags` bitmask: `HAS_SCREEN (1)`, `XRAY (2)`, `CUTAWAY (4)`, `CUTAWAY_KEEP_LESS (8)`, `HAS_UI (16)`, `HAS_SHADOWS (32)`, `HAS_PCB_TEX (64)`. |
| `16..79` | `4..19` | `view_proj` | `[f32; 16]` | Column-major perspective View-Projection matrix (NDC Z ∈ `[0, 1]`), optionally sub-rect mapped via `pack_uniforms_subrect`. |
| `80..95` | `20..23` | `cam_pos` | `[f32; 4]` | `[eye.x, eye.y, eye.z, cutaway_plane]`. |
| `96..111` | `24..27` | `viewport_wh_flags` | `[f32; 4]` | `[width, height, xray_alpha, explode_factor]`. |
| `112..127` | `28..31` | `light_dir` | `[f32; 4]` | `[lx, ly, lz, shadow_bias]` (normalized direction toward key light; default bias `0.0025`). |
| `128..143` | `32..35` | `selected_part_hover_part` | `[u32; 4]` | `[selected_part, hover_part, bg_top_rgb24, bg_bottom_rgb24]`. |
| `144..159` | `36..39` | `screen_params` | `[f32; 4]` | `[brightness, subpixel_strength, powered (0/1), lcd_aspect]`. |
| `160..175` | `40..43` | `screen_dims` | `[u32; 4]` | `[screen_w, screen_h, opaque_draw_count, display_profile]` (`DISPLAY_IPS=0`, `DISPLAY_AGB_REFLECTIVE=1`, `DISPLAY_DMG_OLIVE=2`, `DISPLAY_OLED=3`). |
| `176..239` | `44..59` | `light_vp` | `[f32; 16]` | Column-major orthographic directional shadow-map View-Projection matrix from `build_light_view_proj(bounds, key_dir)`. |
| `240..319` | `60..79` | `reserved` | `[u32; 20]` | `reserved[0] = translucent_draw_count`, `reserved[1..19] = 0`. |

### `source/distribution/desktop/wasm.html.in` Export Contract

`wasm.html.in` auto-detects the Mesh GPU path when `gpu_set_active`, `mesh_uniforms_ptr`, `mesh_parts_ptr`, `mesh_verts_ptr`, and `mesh_indices_ptr` are exported, running **WebGPU** (4× MSAA + 1024×1024 PCF shadows + 3D PCB texture) with automatic fallback to **WebGL 2** (`vec4 u_parts[640]` UBO) and **Canvas 2D software**.

| Wasm Export | Signature | Role |
| :--- | :--- | :--- |
| `session_bytes`, `width`, `height`, `max_width`, `max_height` | `() -> u64/u32` | Memory sizing & initial/max viewport bounds. |
| `boot`, `resize`, `paint` | `(state, ...) -> void/u32` | Session init, resize, and RGBA8 UI/software paint (clears 3D viewport alpha to `0` when GPU active). |
| `button`, `motion`, `cancel`, `scroll`, `key` | `(state, ...)` | Pointer, drag, wheel, and keyboard routing. |
| `gpu_set_active` | `(state, active: u32)` | Enables/disables GPU pass (switches `paint` between alpha-0 overlay and CPU rasterizer). |
| `mesh_uniforms_ptr` | `(state) -> u32` | Pointer to 320-byte `MeshUniforms` (`magic == 0x464D5348` when 3D view is active). |
| `mesh_parts_ptr` | `(state) -> u32` | Pointer to 10,240-byte `[PartMatrix; 128]` (`2,560 × u32`) buffer updated every frame. |
| `mesh_verts_ptr`, `mesh_verts_count` | `(state) -> u32` | Pointer to `[MeshVertex]` (`count * 40` bytes) and vertex count. |
| `mesh_indices_ptr`, `mesh_opaque_count`, `mesh_xray_count`, `mesh_trans_count` | `(state) -> u32` | Pointer to concatenated `[opaque \| xray \| trans]` `u32` indices and per-bucket index counts. |
| `mesh_generation` | `(state) -> u32` | Monotonic generation counter; bump only when static vertex/index buffers change. |
| `mesh_pcb_tex_ptr`, `mesh_pcb_tex_w`, `mesh_pcb_tex_h`, `mesh_pcb_tex_gen` | `(state) -> u32` | Optional 3D baked PCB RGBA8 texture pointer, dimensions, and generation counter (bump when `net_high_mask` changes). |
| `gpu_screen_ptr`, `gpu_screen_len` | `(state) -> u32` | Optional live BGR555 framebuffer buffer for `MAT_SCREEN` display surfaces. |
| `export_ptr`, `export_len`, `export_name_ptr`, `export_name_len`, `export_clear` | `(state) -> u32/u64` | Optional in-memory `.3mf` / `.stl` / `gerbers.zip` browser download trigger. |

---

## 3. Large-Scale Structural CAD, CoG/Anti-Tipping Statics & Scale-Adaptive Shadows

With `MAX_MESH_PARTS = 128` (supporting e.g. 88 individually articulated keys + pedals + tilting panoramic monitor + multi-part cabinet & steel stand in one GPU packet), Fabrica scales cleanly from palm-sized handhelds to meter-scale studio furniture:

- **Parametric Structural & Concert CAD (`{geometry}/structural.omg`)**: Zero-alloc watertight 2-manifold solid generators in integer micrometres (`1 cm = 10,000 um`), emitting directly into `loft::LoftVertex` / `u32` pools:
  - **DIN 8996 88-Key Piano**: Exact layout helpers (`PIANO_88_SPAN_UM = 1,227,200`, `piano_key_is_black`, `piano_key_white_shape`, `piano_key_center_x_um`), `append_piano_white_key` (full/left/right/double-notched L/T profiles with 0.8 mm 45° top chamfer), and `append_piano_black_key` (12.6 → 10.6 mm crown taper with 12° sloped front playing ramp).
  - **Heavy Stand & Articulation Hardware**: `append_hollow_rect_tube` (hollow structural steel box section with inner bore and mitered annular end rims along `AXIS_X/Y/Z`), `append_cnc_trunnion_yoke` (billet tombstone yoke arm with cylindrical through-bore, hardened steel through-axle, retaining collar, and 12-flute friction-locking handwheel), and `append_concert_pedal` (8-station lofted, swan-neck arched brass pedal lever).
- **3D Center-of-Mass, Anti-Tipping & Hinge-Torque Statics (`{geometry}/statics.omg`)**:
  - Models heavy standing assemblies (`MassBody { mass_g, x_mm, y_mm, z_mm, tilt_group }`) with rigid tilting sub-assemblies (`tilt_group == 1` rotated about `TiltPivot { x_mm, y_mm, z_mm, incline_rad }`) over a floor footprint (`SupportBounds`).
  - `analyze_stability` computes a single-pose `StabilityReport` (`total_mass_g`, `cog_x/y/z_mm`, 4-side support margins, front/back overturning safety factors `tip_sf_front`/`tip_sf_back`, signed `hinge_torque_mnm` in mN·m, `cog_inside_support`, and `ul_tip_pass` requiring both front/back SF ≥ 2.0 per UL-1678 / IEC-62368).
  - `sweep_tilt_stability` evaluates `steps + 1` evenly spaced angles across `[0, max_incline_rad]`, returning worst-case margins, minimum safety factors, tightest-point CoG, and peak-magnitude hinge torque.
- **Concert Reference PCBs & Isolated Studio Power (`concert_boards.omg`, `concert_power.omg`)**:
  - `{fabrica_pcb}/concert_boards.omg` provides three DRC-clean, JLCPCB-ready boards — `piano_dsp_mainboard()` (4L 220×120 mm mixed-signal DSP/DAC/XLR with 5 mm split digital/analog plane moat), `keyscan_optical_bank()` (2L 306×45 mm daisy-chainable 22-key optical/Hall strip, 4× span 1,224 mm), and `tv_panorama_mainboard()` (4L 240×130 mm 8-lane eDP T-Con + CathedralOS SoM carrier) — plus verified cross-board links `piano_to_keyscan_link()` and `piano_to_tv_midi_link()`.
  - `{electrical}/concert_power.omg` defines `SRC_STUDIO_24V` (24 V / 120 W / 150 mΩ DC PSU) and `concert_piano_tv_power_model` / `concert_piano_tv_power_tree(brightness_pct, active_voices, som_enabled)` solving 6 isolated domains (`+12 V` LDO, `-12 V` inverting, `+5 V`/`+3.3 V`/`+1.2 V` bucks, `+24 V` Class-D/OLED bus) across 12 thermal loads.
- **Scale-Adaptive Shadows (Metal, WebGPU, WebGL 2)**:
  - `build_light_view_proj(bounds, key_dir)` fits the orthographic shadow frustum to `1.35 ×` the scene bounding-sphere radius, so the same 1024×1024 depth map covers 8 cm handhelds or 140 cm studio stands without tuning.
  - Every GPU backend (`mesh_shader.omg` and `wasm.html.in`) extracts `world_span = 2.0 / max(length(light_vp.col0.xyz), 1e-4)` directly from `light_vp` and applies a scale-adaptive normal receiver offset `n_off = clamp(world_span * 0.0014, 0.012, 0.25)` alongside slope-scaled depth bias over the 3×3 PCF kernel — eliminating peter-panning at handheld scale and shadow acne at furniture scale.

```omega
use {geometry}/structural.omg as st;
use {geometry}/statics.omg as stat;

// Emit a notched DIN 8996 C4 white key + CNC trunnion pivot yoke into a LoftVertex pool.
let ok_k: bool8 = |st|::append_piano_white_key(|st|::piano_key_center_x_um(39u32), 0, 0, |st|::piano_key_white_shape(39u32), @mutable verts[..], @mutable idx[..], @mutable cur);
let ok_y: bool8 = |st|::append_cnc_trunnion_yoke(-600000, 120000, 920000, 24000, 56000, 90000, 10000, @mutable verts[..], @mutable idx[..], @mutable cur);

// Sweep tilting panoramic monitor from 0 to 25 deg (0.436 rad) under a 100 N horizontal tip test at 1.1 m height.
let piv: |stat|::TiltPivot = |stat|::TiltPivot { x_mm: 0.0f32, y_mm: 920.0f32, z_mm: -120.0f32, incline_rad: 0.0f32 };
let foot: |stat|::SupportBounds = |stat|::SupportBounds { min_x_mm: -660.0f32, max_x_mm: 660.0f32, min_z_mm: -340.0f32, max_z_mm: 280.0f32 };
let rep: |stat|::StabilityReport = |stat|::sweep_tilt_stability(@bodies[..], piv, 0.436f32, 16u32, foot, 100.0f32, 1100.0f32);
// Check: rep.ul_tip_pass && rep.cog_inside_support && rep.tip_sf_front >= 2.0f32 && rep.tip_sf_back >= 2.0f32
```

---

## 4. End-to-End Consumer Recipes

### Recipe 1: Sculpted Multi-Cutout Shell + Folding Barrel Hinge + DFM & 3D Export

```omega
use {geometry}/profiles.omg;
use {geometry}/loft.omg;
use {geometry}/hinge.omg;
use {geometry}/normals.omg;
use {geometry}/dfm_print.omg as dfm;
use {fabrica_manufacturing}/stl.omg;

// 1. Author a folding AGS-101 base shell contour (82.0 x 84.6 mm) with multi-cutout top face.
let rings: [|loft|::Ring2D; 4] = [
    |profiles|::make_gba_sp_contour_ring(0, 0, 40000, 41300, 5700, 0, 36u32),
    |profiles|::make_gba_sp_contour_ring(0, 0, 41000, 42300, 6500, 1400, 36u32),
    |profiles|::make_gba_sp_contour_ring(0, 0, 41000, 42300, 6500, 11100, 36u32),
    |profiles|::make_gba_sp_contour_ring(0, 0, 40000, 41300, 5700, 12500, 36u32)
];
let cuts: [|loft|::CutoutRect; 2] = [
    |loft|::CutoutRect { x0_um: -28000, y0_um: -18000, x1_um: -8000, y1_um: 2000, depth_um: 2400 },
    |loft|::CutoutRect { x0_um: 10000, y0_um: -14000, x1_um: 28000, y1_um: 4000, depth_um: 2400 }
];
mutable verts: [|loft|::LoftVertex; 4096];
mutable idx: [u32; 12288];
mutable cur: |loft|::MeshCursor = |loft|::empty_cursor();
let ok_shell: bool8 = |loft|::append_lofted_shell_multi_cutout(@rings[..], true, @cuts[..], @mutable verts[..], @mutable idx[..], @mutable cur);

// 2. Attach mating barrel-hinge knuckles + recompute crease-aware smooth normals.
let ok_hinge: bool8 = |hinge|::append_barrel_hinge_knuckles(0, 42300, 11500, 68000, 4200, 1800, 5u32, false, 300, 20u32, @mutable verts[..], @mutable idx[..], @mutable cur);
|normals|::recompute_smooth_normals(@mutable verts[..], cur.vcount, @idx[..], cur.icount, 0.743f32);

// 3. Verify printability under FDM (1.2 mm wall, 45 deg overhang) & SLA (0.8 mm wall) rules, then export STL.
let rep_fdm: |dfm|::PrintDfmReport = |dfm|::check_print_dfm(@verts[..], cur.vcount, @idx[..], cur.icount, |dfm|::fdm_rules());
let rep_sla: |dfm|::PrintDfmReport = |dfm|::check_print_dfm(@verts[..], cur.vcount, @idx[..], cur.icount, |dfm|::sla_rules());
mutable stl_out: [u8; 262144];
let stl_len: u64 = |stl|::write_binary_stl(@verts[..], cur.vcount, @idx[..], cur.icount, "AGS-101 Base Shell (mm)", @mutable stl_out[..]);
let stl_ok: bool8 = |stl|::verify_binary_stl(@stl_out[..stl_len]);
```

### Recipe 2: 4-Layer Auto-Routed PCB + Cross-Board Interconnect + 13-File JLCPCB Fab-Pack

```omega
use {fabrica_pcb}/board.omg as pcb;
use {fabrica_pcb}/router.omg;
use {fabrica_pcb}/interconnect.omg as ic;
use {fabrica_pcb}/gerber.omg;
use {fabrica_pcb}/gerber_verify.omg as gv;
use {fabrica_pcb}/layouts.omg;
use {fabrica_pcb}/concert_boards.omg as cb;
use {fabrica_manufacturing}/fab_pack.omg;

// 1. Build a 4-layer board (`layer_count = 4`, inner GND/PWR CopperZones) & auto-route all nets.
mutable sp_board: |pcb|::Board = |layouts|::ags_sp_unrouted_pcb();
let r_rep: |router|::RouteReport = |router|::route_board(@mutable sp_board, |router|::default_route_config());

// 2. Verify cross-board mating (e.g. Piano DSP J7 <-> Keyscan J_IN, or Mainboard J2 <-> Cartridge EDGE1).
let dsp: |pcb|::Board = |cb|::piano_dsp_mainboard();
let ks: |pcb|::Board = |cb|::keyscan_optical_bank();
let link: |ic|::BoardLink = |cb|::piano_to_keyscan_link();
let ic_rep: |ic|::InterconnectReport = |ic|::verify_board_link(@dsp, @ks, @link);

// 3. Audit RS-274X Gerber X2 + Excellon drill output and stream 13-file 4-layer JLCPCB ZIP.
mutable gbr_buf: [u8; 65536];
let n_top: u64 = |gerber|::emit_gerber_top(@sp_board, @mutable gbr_buf[..]);
let audit_top: |gv|::GerberAudit = |gv|::verify_gerber(@gbr_buf[..n_top]);
mutable zip_buf: [u8; 524288];
let zip_len: u64 = |fab_pack|::write_gerber_zip(@sp_board, @mutable zip_buf[..]); // 13 files for 4L, 11 for 2L
```

### Recipe 3: Multi-Rail Power & Thermal Simulation

Use `{electrical}/power_tree.omg` (`dmg01_power_tree`, `agb001_power_tree`, `ags101_power_tree`) or `{electrical}/concert_power.omg` (`concert_piano_tv_power_tree`):

```omega
use {electrical}/power_tree.omg as pt;
use {electrical}/concert_power.omg as cp;

// 1S Li-Ion handheld (AGS-101 at 3.85 V, brightness level 2, USB charging off)
let hh_tree: |pt|::PowerTree = |pt|::ags101_power_tree(3850, 2u32, false);
let hh_rep: |pt|::PowerTreeReport = |pt|::solve_power_tree(@hh_tree);

// 24V/120W 6-rail concert piano + panoramic OLED TV (80% brightness, 32 active voices, CathedralOS SoM active)
let cp_rep: |pt|::PowerTreeReport = |cp|::concert_piano_tv_power_tree(80u32, 32u32, true);
// Check: rep.all_rails_ok, rep.thermal_ok, rep.max_tj_dc, rep.total_power_mw, rep.brownout
```

### Recipe 4: 128-Part Parent-Child `mat4` Kinematics + 3D Textured PCB + Shadows + 4× MSAA

```omega
use {fabrica_rendering}/mesh_packet.omg as mp;
use {fabrica_rendering}/mesh_scene.omg as ms;
use {fabrica_rendering}/pcb_texture.omg as pcb_tex;
use {fabrica_rendering_gpu}/mesh_pass.omg;

// 1. Configure articulated parent-child hierarchy (up to 128 parts, cycle-safe depth <= 8):
|ms|::set_part_parent(@mutable scene, 3u32, 2u8);
|ms|::set_part_parent(@mutable scene, 4u32, 2u8);
|ms|::set_part_pose(@mutable scene, 2u32, 0.0, 0.0, 0.0, 0.0, 4.23, 1.15, lid_angle_rad, 0.0, 0.0, 0u32);
|ms|::set_display_profile(@mutable scene, |mp|::DISPLAY_OLED); // DISPLAY_IPS / DISPLAY_AGB_REFLECTIVE / DISPLAY_DMG_OLIVE / DISPLAY_OLED
|ms|::set_shadows_enabled(@mutable scene, true);
|ms|::set_has_pcb_texture(@mutable scene, true);
|ms|::resolve_kinematics(@mutable scene); // populates scene.part_mats[0..128] (10,240 bytes)

// 2. Bake live 512x256 RGBA8 3D PCB texture whenever net_high_mask changes (MAT_PCB_TEXTURED).
_ = |pcb_tex|::bake_pcb_texture(@board, true, net_high_mask, @mutable pcb_rgba[..], 512u32, 256u32);
_ = |mesh_pass|::update_pcb_rgba(@mutable renderer, @device, @pcb_rgba[..], 512u32, 256u32);

// 3. Render every frame: Pass 1 (1024x1024 shadow map) + Pass 2 (4x MSAA Retina resolve + UI overlay).
_ = |ms|::pack_uniforms_subrect(@scene, pose, win_w, win_h, vp_x, vp_y, vp_w, vp_h, true, @mutable uniforms);
let s1: bool8 = |mesh_pass|::render_shadow_pass(@mutable renderer, @device, @uniforms, @scene.part_mats[..]);
let s2: bool8 = s1 && |mesh_pass|::ensure_msaa_targets(@mutable renderer, @device, win_w, win_h);
let s3: bool8 = s2 && |gpu_pres|::begin_with_msaa_depth(@device, @surface, @mutable pass, @renderer.msaa_color, @renderer.msaa_depth, true, true);
let s4: bool8 = s3 && |mesh_pass|::record(@mutable renderer, @device, @mutable pass, @uniforms, @ui_rgba[..], win_w, win_h);
_ = |gpu_pres|::present(@mutable pass);
```

### Recipe 5: Headless CLI (`fabrica-headless`) & Stdio MCP Server (`fabrica-mcp`)

Build with `make fabrica-headless fabrica-mcp` (`build/fabrica-headless`, `build/fabrica-mcp`) or run the CI verification suites with `make test-headless test-mcp`:

```sh
# Built-in device inspection, DFM, routing, PCB textures, and manufacturing bundles
build/fabrica-headless inspect flashlight > build/headless_out/flashlight.json
build/fabrica-headless dfm-check ags_sp
build/fabrica-headless auto-route ags_sp build/headless_out/ags_sp_routed.kicad_pcb
build/fabrica-headless kicad-check build/headless_out/ags_sp_routed.kicad_pcb
build/fabrica-headless interconnect-check
build/fabrica-headless stl flashlight build/headless_out/flashlight.stl
build/fabrica-headless pcb-tex ags_sp build/headless_out/ags_sp_pcb_tex.png
build/fabrica-headless fab-pack ags_sp build/headless_out/ags_sp_gerbers.zip

# Pillar 1-3 CAD commands: compact lint, dimensioned SVG blueprints, STEP AP214, calibration coupons
build/fabrica-headless lint concert_piano
build/fabrica-headless lint bracket.fpart
build/fabrica-headless draw concert_piano build/headless_out/concert_piano.svg
build/fabrica-headless step concert_piano build/headless_out/concert_piano.step
build/fabrica-headless coupon fdm build/headless_out/fdm_coupon.3mf

# Stdio JSON-RPC 2.0 MCP server (tools: eval, inspect, render, export)
build/fabrica-mcp
```

### Recipe 6: Single-Source-of-Truth Pipeline (`.fab` → `pcb::Board` → 3D PCBA → Bosses/Lips → 10-Gate Audit)

New and updated consumer hardware twins should **never** hand-stack placeholder boxes for ICs/connectors, hardcode boss coordinates, use coarse `< 36`-side circular parts, or skip interference/insertion/visual checks. Always wire the full **10-gate** pipeline (`device_audit::run_10gate_device_audit`):

```omega
use {fabrica_pcb}/netlist_bind.omg as nb;
use {geometry}/fits.omg;
use {geometry}/fasteners_cad.omg as fast;
use {geometry}/enclosure_mates.omg as mates;
use {geometry}/aperture.omg as ap;
use {geometry}/tessellate.omg;
use {fabrica_rendering}/pcba_mesh.omg as pcba;
use {fabrica_design}/fit_verify.omg as fv;
use {fabrica_design}/visual_lint.omg as vlint;
use {fabrica_design}/device_audit.omg as audit;

// 1. Bind & verify pcb::Board strictly against its .fab / SchematicSpec (0 missing ICs/pins, 0 phantom nets).
let nb_rep: |nb|::NetlistBindReport = |nb|::verify_board_against_spec(@board, @spec);

// 2. Procedurally emit FR-4 textured substrate + EVERY footprint directly from pcb::Board.
mutable pcba_rep: |pcba|::PcbaEmitReport = |pcba|::empty_emit_report();
_ = |pcba|::emit_pcba_from_board(@mutable scene, @mutable verts[..], @mutable idx[..], @board, place, @mutable pcba_rep);

// 3. Emit high-res smooth chordal enclosure shell (`tessellate::emit_smooth_filleted_box` or `subd::subd_eval_to_loft`)
//    plus PCB-driven concentric lower M3 heat-set bosses + upper counterbores + interlocking parting lip.
let prof: |fits|::ProcessProfile = |fits|::fdm_profile();
let plan: |mates|::BoardMountPlan = |mates|::extract_board_mounts(@board, 12000, 11000, 8000);
let mate_rep: |mates|::EnclosureMateReport = |mates|::emit_pcb_driven_bosses(@plan, 0, 40000, |fast|::M3, |fits|::FIT_HEATSET, prof, @mutable lower_tm, @mutable upper_tm);
let lip_lo: |fast|::LipMateSpec = |fast|::add_shell_parting_lip(0, 0, 244000, 142000, 22000, 2400, 2000, false, prof, @mutable lower_tm);
let lip_hi: |fast|::LipMateSpec = |fast|::add_shell_parting_lip(0, 0, 244000, 142000, 22000, 2400, 2000, true, prof, @mutable upper_tm);

// 4. Enforce all 10 release gates (netlist, DRC, connectivity, interconnect, 3D PCBA parity,
//    apertures, DFM, post-mesh bore/boss fits + enclosure mates, assembly contacts + insertion path,
//    and Gate 10 `visual_lint::visual_profile_strict()` anti-faceting & watertight seam-hole check).
let dev_rep: |audit|::DeviceAuditReport = |audit|::run_10gate_device_audit(
    @board_a, @spec, true, @board_b, @link, @bodies[..], @edge_conns[..], @apertures[..],
    @shell_verts[..], sv_n, @shell_idx[..], si_n, |dfm|::fdm_rules(),
    @lower_tm, @bosses[..], boss_n, prof, mate_rep, @parts[..], part_n, 50, ins_spec, @obstacles[..], obs_n
);
// Gate: |audit|::device_audit_10gate_passed(dev_rep) == true
// Compact LLM visual lint line (`VISUAL ok open_edges=0 nm_edges=0 max_curve_step=7.5deg min_cyl_sides=48 faceted=0`):
let vlen: u64 = |vlint|::format_visual_lint_compact(dev_rep.visual_lint, @mutable vbuf[..]);
```

### Recipe 7: Process-Aware Hole Fits, Fastener Mechanics & Calibration Coupon (`fits.omg`, `fasteners_cad.omg`)

```omega
use {geometry}/fits.omg;
use {geometry}/fasteners_cad.omg as fast;
use {geometry}/mesh.omg;
use {fabrica_manufacturing}/three_mf.omg as tmf;

// 1. Apply measured Go/No-Go coupon calibration to FDM profile & solve M3 close-fit bore diameter.
let cal: |fits|::CalibrationOverride = |fits|::CalibrationOverride { active: true, measured_bias_vert_um: -180, measured_bias_horiz_um: -320, measured_tol_um: 90 };
let prof: |fits|::ProcessProfile = |fits|::apply_calibration(|fits|::fdm_profile(), cal);
let m3_win: |fits|::FitWindow = |fits|::solve_hole_fit(3000, |fits|::FIT_CLOSE, prof, |fits|::AXIS_VERTICAL);

// 2. Emit watertight gusseted M3 heat-set boss, horizontal teardrop counterbore, and cantilever snap-fit.
mutable tm: |mesh|::TriMesh = |mesh|::empty_mesh();
let bspec: |fast|::BossSpec = |fast|::add_screw_boss(0, 0, 0, 8000, |fast|::M3, |fits|::FIT_HEATSET, prof, 4u32, @mutable tm);
let pspec: |fast|::PocketSpec = |fast|::add_cbore_pocket(20000, 0, 0, 8000, |fast|::M3, |fits|::AXIS_HORIZONTAL, prof, @mutable tm);
let srep: |fast|::SnapFitReport = |fast|::add_cantilever_snap_fit(40000, 0, 0, 14000, 1600, 6000, 1200, |fast|::MAT_ABS, false, prof, @mutable tm);

// 3. Generate watertight 72 x 28 x 6 mm FDM Go/No-Go calibration coupon (6 vert bores + horiz teardrop) -> .3mf.
mutable coupon_tm: |mesh|::TriMesh = |mesh|::empty_mesh();
let cspec: |fits|::CouponSpec = |fits|::build_calibration_coupon_mesh(prof, true, @mutable coupon_tm);
let n_3mf: u64 = |tmf|::write_trimesh_3mf(@coupon_tm, "fdm_coupon", @mutable out_buf[..]);
```

### Recipe 8: Post-Mesh Bore Audit, Pairwise Contacts & Insertion-Path Verification (`fit_verify.omg`)

```omega
use {design}/fit_verify.omg as fv; // or {fabrica_design}/fit_verify.omg
use {geometry}/solid.omg;

// 1. Independently measure tessellated inner bore ID, boss OD, radial wall, and roundness directly from TriMesh.
let bore_rep: |fv|::BoreAuditReport = |fv|::verify_boss_fits(@lower_tm, @bosses[..], boss_n, prof);

// 2. Check all pairwise 3D assembly clearances and format a ~60-token LLM-readable diagnostic summary.
let contact_rep: |fv|::AssemblyContactReport = |fv|::check_assembly_contacts(@parts[..], part_n, 50);
let txt_len: u64 = |fv|::format_contact_report_compact(@contact_rep, @parts[..], @mutable txt_buf[..]);

// 3. Prove straight drop-in or tilted port-first PCB insertion clearance against enclosure walls/ribs.
let ins_rep: |fv|::InsertionPathReport = |fv|::verify_insertion_path(pcb_box, 0, 0, 50000, 16u32, 15u32, @walls[..], wall_n);
```

### Recipe 9: `Fabrica-Pipe` DSL (`part_dsl.omg`), 2D SVG Blueprints (`svg_blueprint.omg`) & STEP AP214 (`step_ap214.omg`)

```omega
use {geometry}/part_dsl.omg as dsl;
use {fabrica_manufacturing}/svg_blueprint.omg as bp;
use {fabrica_manufacturing}/step_ap214.omg as step;

// 1. Evaluate a transactional Fabrica-Pipe script (auto-rolls back with `; fix:` hints on invalid ops).
mutable sc: |dsl|::DslScene = |dsl|::empty_scene(true);
let ev: |dsl|::EvalResult = |dsl|::eval_script(@mutable sc, "process(\"fdm\")\nbase = box(80, 50, 4) | fillet(1.5) | select(top)\nboss1 = boss(M3, heatset, h=8, ribs=4) | at(-30, -18, 4)\n");
let obs_n: u64 = |dsl|::observe_dsl_scene(@sc, @mutable obs_buf[..]);

// 2. Export dimensioned 2D PCB-to-enclosure alignment blueprint SVG & self-verify.
let svg_n: u64 = |bp|::write_board_enclosure_blueprint_svg(@board, 244000, 40000, 142000, "DSP ENCLOSURE", @mutable svg_buf[..]);
let svg_ok: bool8 = |bp|::verify_svg_blueprint(@svg_buf[..svg_n]);

// 3. Export analytic plate (true CYLINDRICAL_SURFACE bores/bosses + TOROIDAL_SURFACE fillet rings)
//    or TriMesh to ISO 10303-21 STEP AP214 & self-verify (0 dangling refs, `toroidal_surface_count >= 1`).
mutable plate: |step|::StepPart = |step|::make_plate_part("CHASSIS_RAIL", 244000, 142000, 4000, 6000);
_ = |step|::add_through_bore(@mutable plate, 18000, 17000, 3400);
_ = |step|::add_boss(@mutable plate, 122000, 26000, 10120, 4200, 8000);
_ = |step|::add_fillet_ring(@mutable plate, 122.0, 71.0, 14.0, 2.5); // analytic TOROIDAL_SURFACE
let step_n: u64 = |step|::write_analytic_plate_step(@plate, @mutable step_buf[..]);
let step_rep: |step|::StepAuditReport = |step|::verify_step_ap214(@step_buf[..step_n]);
// Also: |step|::write_trimesh_step_ap214(@tri_mesh, "TRUNNION_YOKE", @mutable step_buf[..])
```

### Recipe 10: High-Res Smooth Geometry (`tessellate.omg`, `subd.omg`, `sdf_solid.omg`, `sculpt.omg`) & Gate 10 `visual_lint.omg`

All smooth streaming emitters bypass the 512-vertex `TriMesh` cap and stream directly into caller `LoftVertex` pools (`reaches none`, zero heap):

```omega
use {geometry}/tessellate.omg;
use {geometry}/subd.omg;
use {geometry}/sdf_solid.omg as sdf;
use {geometry}/sculpt.omg;
use {fabrica_design}/visual_lint.omg as vlint;

// 1. Curvature-adaptive chordal smooth cylinder (>= 36 sides), 12-edge/8-corner filleted box, and toroidal ring:
_ = |tessellate|::emit_smooth_cylinder(0, 0, 0, 13000, 12000, 18000, 1u32, |tessellate|::SAGITTA_CAD_MM, false, true, @mutable lv[..], @mutable li[..], @mutable cur);
_ = |tessellate|::emit_smooth_filleted_box(0, 0, 20000, 244000, 142000, 40000, 2000, 0.003, @mutable lv[..], @mutable li[..], @mutable cur);
_ = |tessellate|::emit_smooth_torus_ring(0, 0, 0, 14000, 2500, 2u32, |tessellate|::SAGITTA_PREVIEW_MM, @mutable lv[..], @mutable li[..], @mutable cur);

// 2. Smooth multi-station streaming loft (up to 128 ring segs, analytical smooth side normals + split caps):
_ = |sculpt|::loft_multi_station_smooth(@stations[..], 4u32, 48u32, |tessellate|::SAGITTA_PREVIEW_MM, true, true, @mutable lv[..], @mutable li[..], @mutable cur);

// 3. Creased Catmull-Clark Subdivision (DeRose-Kass-Truong, 1..3 levels, sharp base + smooth dome):
let cage: |subd|::SubdCage = |subd|::make_subd_box_cage(268.0, 96.0, 58.0, |subd|::CREASE_SHARP, 0u8);
_ = |subd|::subd_eval_to_loft(@cage, 2u32, 0.707f32, @mutable lv[..], @mutable li[..], @mutable cur);

// 4. Polynomial C2 Smooth-Boolean SDF Solid + 2-Slice Watertight Surface Nets (< 40 KB stack):
mutable prog: |sdf|::SdfProgram = |sdf|::empty_sdf_program();
_ = |sdf|::add_sdf_box(@mutable prog, |sdf|::OP_UNION, 0.0, 0.0, 0.0, 0.0, 20.0, 12.0, 6.0, 2.0);
_ = |sdf|::add_sdf_cyl_z(@mutable prog, |sdf|::OP_SMOOTH_UNION, 3.0, 0.0, 0.0, 5.0, 6.0, 5.0);
_ = |sdf|::extract_sdf_to_loft(@prog, -26.0, -18.0, -10.0, 26.0, 18.0, 14.0, 24u32, 20u32, 20u32, @mutable lv[..], @mutable li[..], @mutable cur);

// 5. Gate 10 `LintProfile::Visual`: welds normal-split seams at 1 um & enforces 0 seam holes + anti-faceting:
let vrep: |vlint|::VisualLintReport = |vlint|::check_visual_smoothness_loft(@lv[..], cur.vcount, @li[..], cur.icount, |vlint|::visual_profile_strict());
// `vrep.passed && vrep.open_boundary_edges == 0 && vrep.non_manifold_edges == 0 && vrep.faceted_curve_edges == 0 && vrep.effective_min_cyl_sides >= 36`
```

### Recipe 11: Shared `CathedralOS/Nostalgia` Workbench Hosting Layer (`workbench_host.omg`, `bundle_html_lib.omg`)

External desktop and browser workbenches (`CathedralOS/Nostalgia`, `CathedralOS/Atlantis`, `samples/concert_piano`) share device-agnostic hosting logic and zero-Python HTML bundling from `source/distribution/desktop/`:

- **`workbench_host.omg`** (`reaches none`, `wasm32_freestanding`-compatible): provides `HostViewportState`, `host_init_viewport`, `host_resize_viewport` (HiDPI `scale_milli`), `host_set_gpu_backend` (`HOST_GPU_CPU`/`WEBGPU`/`METAL`/`WEBGL2`), left-drag orbit / right-or-shift-drag pan / click-threshold state machine (`host_begin_drag`, `host_update_drag`, `host_end_drag`, `host_cancel_drag`), `host_apply_wheel_zoom`, `host_key_to_camera_preset`, `host_usb_to_key`, `host_wasm_button_to_host`, `host_pack_export_meta` / `host_clear_export`, and `host_should_upload_mesh` / `host_should_upload_pcb_tex` / `host_bump_*_gen`.
- **`bundle_html_lib.omg` & `build/fabrica-bundle-html`**: pure-Omega RFC 4648 Base64 Wasm→HTML bundler (`bundle_wasm_into_html`, `encode_base64`, `base64_encoded_len`) that replaces `<title>...</title>` and injects `.wasm` into `wasm.html.in` (`<script id="module" type="application/wasm">`, `__WASM_BASE64__`, or `FABRICA_WASM_B64`). Build and invoke without shell/Python glue:
  ```sh
  make OMEGA="$OMEGA" fabrica-bundle-html test-bundle-html
  build/fabrica-bundle-html source/distribution/desktop/wasm.html.in my_app.wasm build/my_app.html "My Hardware Workbench"
  ```

### Recipe 12: Scan-Driven Reference Extraction (`ref_extract.omg`, `ref_diff.omg`), `contour_shell.omg`, Molded Relief PBR & Shared `studio_crt`

Consumers building real physical hardware twins (`CathedralOS/Nostalgia` 12-console fleet) drive shells directly from 1:1 OEM `.stl`/`.3mf`/`.obj` laser scans (up to 512 MiB) and prove geometric + visual fidelity objectively before merging:

- **Headless Scan Extraction & Geometric Proof (`build/fabrica-headless`)**:
  ```sh
  # Extract dense multi-station perimeter loops & 64-sector angular hull tables from real scans:
  build/fabrica-headless ref-contours scan.obj z 24 --omega
  # Measure bidirectional surface distance (med/p95/max mm) + 3-axis 192x192 silhouette IoU (Gate 12):
  build/fabrica-headless ref-diff generated.stl reference_scan.obj --align-axes
  # Compose pure-Omega [BEFORE | AFTER | REAL STUDIO PHOTO] PNG visual audit sheet:
  build/fabrica-headless compare-sheet before.png after.png real_ref.png compare.png "DEVICE AUDIT"
  ```
- **Scan-Driven Contour Clamshells (`source/geometry/contour_shell.omg`)**: `emit_contour_loft_solid`, `emit_contour_clamshell_half`, `emit_tapered_recessed_bezel`, and `emit_carved_molded_louvers` construct smooth watertight shells directly from extracted contour loops. When authoring custom CW-perimeter lofts rising along `+Z`, ALWAYS compute outward normals as **`tv × tu`** so WebGPU/WebGL2 Fresnel rim lighting renders solid opaque ABS plastic (never inverted/frosted).
- **Self-Colored Molded Relief & Shared Studio CRT (`source/rendering/`)**:
  - `decal_mesh.omg`: `emit_molded_etch_text_3d`, `emit_molded_oval_badge_3d`, and `emit_molded_button_glyph_3d` emit true 45°-beveled self-colored injection-molded relief shaded consistently with calibrated multi-material PBR (`MAT_MATTE_TEXTURED_ABS`, `MAT_SATIN_ABS`, `MAT_SEMI_GLOSS_TRIM`, `MAT_METALLIC_PAINT`, `META_DECAL_BIT`) and quadratic crevice AO across CPU (`mesh_render.omg`), Metal (`mesh_shader.omg`), and the single canonical WebGPU/WebGL2 host bridge (`source/distribution/desktop/scene3d_mesh_gpu.js`).
  - `studio_crt.omg`: `emit_studio_pvm_crt_cm` and `emit_studio_bench_cm` provide a unified grounded `STUDIO PVM-14` broadcast CRT + matte bench for home console workbenches.

### Recipe 13: Analytic CAD + Offline Scan Oracle, 2-Half Clamshells, Port Shrouds, C² Spline Cables & Gates 13–14 (`< 400 ms` Boot, `< 4.0 ms` Idle Frame)

- **Offline Scan Oracle & 60 FPS Idle Rule**: Never bundle raw or QEM-decimated `.fmesh` laser scans into runtime Wasm/HTML workbenches and never run O(N²) runtime triangle culling (`cull_coplanar_tris_range`). Extract exact 0.1 mm station measurements offline with `fabrica-headless ref-contours` / `ref-diff`, author lightweight Analytic CAD / Creased SubD, and enforce **`app.boot() < 400 ms`** AND **idle `tick() + paint() < 4.0 ms/frame`** in Node V8 Wasm (avoid stepping full CPU/GPU software emulation loops at idle before a user ROM is loaded).
- **2-Half Hollow Creased SubD Clamshells & Controller PCBs (`source/geometry/clamshell_subd.omg`, `screw_well.omg`)**:
  - Use `clamshell_subd::emit_subd_clamshell_pair` / `split_clamshell_v_groove` to split closed ergonomic control cages into genuine hollow Upper + Lower shells with a crisp `0.25–0.30 mm` V-groove parting seam and `0.40 mm` interlocking lip clearance, plus `screw_well::emit_recessed_screw_boss_well` for recessed Phillips #1 and Y0 Tri-Wing rear screw wells.
  - Populate a real routed controller `pcb::Board` (0 DRC, verified Gerber ZIP) inside every 2-half controller clamshell via `pcba_mesh::emit_pcba_from_board`, exposing it in BOTH 3D Explode/X-Ray and the workbench `PCB` tab board switcher.
- **Exact-Contour Cutouts, Watertight Port Shrouds & Dark Vent Baffles (`source/geometry/port_shroud.omg`, `precision_features.omg`)**:
  - Use `port_shroud::emit_exact_button_well_cutout` instead of depressing coarse heightfield grids for deck switches/buttons (zero warped plastic).
  - Wrap every punched rear/side I/O port cutout in `port_shroud::emit_port_recess_shroud` (5-sided watertight recessed baffle collar) so grazing camera angles never see open holes onto the PCB.
  - Pair `precision_features::emit_open_waffle_vent_grille_mm` with `port_shroud::emit_dark_vent_mesh_baffle` (low-AO matte charcoal light-trap baffle tagged `MAT_XRAY | MAT_CUTAWAY`) so vents read authentically dark externally while exposing interior fans/heatsinks in X-Ray, Explode, and Cutaway views.
- **80-Station C² Spline Rubber Cables (`source/geometry/cable_spline.omg`, `cable_harness.omg`, `cable_emit.omg`)**:
  - Solve bench-resting controller, A/V, breakaway, and power cords once at setup time via `solve_cable_c2_spline` + `emit_cable_spline_cm` (clamped Cox-de Boor C² cubic B-spline with locked plug-exit tangents `dot >= 0.99`, `R_min >= 4 * r_wire`, `max_turn_deg <= 6°`, zero accordion buckling, zero FPS runtime cost; legacy `emit_cable_solution_cm` and `emit_cable_bundle_rca_cm` automatically resample via C² spline).
- **Far-Zoom Depth-Safe Shading, Universal X-Ray & Gates 13–15 (`scene3d_mesh_gpu.js`, `zfight_lint.omg`, `scene_lint.omg`, `scene_interference.omg`, `light_leak_lint.omg`)**:
  - `META_DECAL_BIT` (`MAT_FLAG_DECAL_BIASED`) applies ray-aligned view-distance-adaptive decal pull (`0.12 mm` close -> `0.65 mm` at `120 cm` far zoom, strictly `< 1.2 mm` thin covers) plus hardware slope-scaled depth bias (`depthBias: -1, depthBiasSlopeScale: -1.5` / `gl.polygonOffset(-1.5, -1.0)`) and smooth cavity direct-light attenuation (`cavity_vis = smoothstep(0.25, 0.72, ao)`).
  - **Universal X-Ray**: Tag all outer console & controller shell walls (including translucent `MAT_GLACIER_SHELL` bodies) with `|prim|::MAT_XRAY` while keeping internal PCBs, drives, shields, batteries, and rumble motors opaque (`~MAT_XRAY`); `partitionMeshIndices` automatically ghosts all `MAT_XRAY` geometry across WebGPU, WebGL2, Metal, and CPU.
  - **Offline Scan-to-SubD Fitter (`subd_fit.omg`, `fabrica-headless fit-subd`), 3-Point Desk Grounding (`desk_ground.omg`) & Stepped Overlap Lips (`overlap_lip.omg`)**: Fit symmetric pure-quad SubD control cages offline to 1:1 scans (`ref-diff --fail-p95 1.5 --fail-iou 0.92`), seat desk-resting controllers via `desk_ground::seat_loft_on_bench_plane` (`min_y_mm == 0.00`, 3-point tripod contact), and seal parting seams, circular lids, battery doors, and rear I/O cutouts with `overlap_lip::emit_shell_overlap_lip` + `emit_jack_bulkhead_collar`.
  - Enforce **Gate 13** (`zfights == 0`, `far_zoom_zfights == 0`), **Strict Gate 14** (`strict_smoothness_profile_cm()` `faceted_edges == 0`, `pinch_tris == 0`, `clearance_violations == 0`, `scene_interference::check_closed_state_interference` `closed_interf_viol == 0`), and **Gate 15** (`light_leak_lint::check_scene_pcb_light_leaks_cm_buffers` `pcb_hits == 0`) across the entire assembled studio scene before shipping any workbench PR.

---

## 5. Architectural Note: OS & Display-Sink Integration (`MAT_SCREEN`)

`Fabrica` deliberately never imports or couples to any CPU/OS emulator (`CathedralOS/OsEmu`, `CathedralOS/Atlantis`, etc.). Instead, it exposes a **display-sink contract**: any mesh quad tagged with `MAT_SCREEN (64)` and `[0, 1]` UVs receives live pixels via `MeshScene::set_screen_state(w, h, powered, brightness, subpixel)` + `set_display_profile(DISPLAY_OLED | DISPLAY_IPS | ...)` and host framebuffer upload (`mesh_pass::update_lcd_rgba` for RGBA8 scanout, `mesh_pass::update_lcd_bgr555` / `gpu_screen_ptr` for BGR555).

External workbench hosts compose both sides with strict one-way dependencies (`Host -> Fabrica` and `Host -> OsEmu`): for example, a concert piano + panoramic monitor host can run `CathedralOS` inside `CathedralOS/OsEmu`, read the guest's UEFI GOP linear framebuffer scanout each frame, and upload/pack it directly into the tilting monitor's `MAT_SCREEN` surface (`DISPLAY_OLED`) while routing host keyboard/MIDI/pointer events back into the guest — keeping `Fabrica` pure, deterministic, and `wasm32_freestanding`-clean.
