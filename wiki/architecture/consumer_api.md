# Fabrica Consumer API Reference

[Home](../../README.md) · [Repository architecture](repository_layout.md) · [Physical projects](projects.md)

This document is the canonical API reference for external hardware repositories consuming `CathedralOS/Fabrica` — including `CathedralOS/Atlantis` (Game Boy DMG-01, Game Boy Advance AGB-001, and folding Game Boy Advance SP AGS-101) and future multi-board physical devices.

Every core Fabrica library package is pure Omega with **zero heap allocation**, **zero external dependencies**, and deterministic `reaches none` verification so the exact same models run on native macOS/Linux, `wasm32_freestanding` browser builds, and headless CI verifiers.

---

## 1. Package Discoverability Table

| Package (`build.omg` name) | Path | Primary Entry Points | Responsibilities | `wasm32_freestanding` & `reaches none` |
| :--- | :--- | :--- | :--- | :--- |
| `geometry` | `source/geometry/` | `profiles.omg`, `loft.omg`, `hinge.omg`, `normals.omg`, `dfm_print.omg`, `sketch.omg`, `solid.omg`, `fit.omg`, `turning.omg` | Cubic Bézier 2D contours (`DMG`, `AGB`, `AGS-101`), multi-cutout lofted shells, barrel-hinge knuckles & bosses, crease-aware smooth normals, FDM/SLA 3D-print DFM & enclosure fit checks. | Yes (`reaches none`, zero alloc) |
| `fabrica_manufacturing` | `source/manufacturing/` | `plate_3mf.omg`, `three_mf.omg`, `stl.omg`, `obj.omg`, `fab_pack.omg`, `zip32.omg`, `crc32.omg` | Multi-part auto-nested `.3mf` build plates, IEEE-754 binary `.stl` (+ `verify_binary_stl`), Wavefront `.obj`, and 11-file (2L) / 13-file (4L) JLCPCB/PCBWay `gerbers.zip` streaming packager. | Yes (`reaches none`, zero alloc) |
| `fabrica_pcb` | `source/pcb/` | `board.omg`, `packages.omg`, `router.omg`, `interconnect.omg`, `drc.omg`, `connectivity.omg`, `gerber.omg`, `gerber_verify.omg`, `kicad.omg`, `silk_font.omg`, `layouts.omg` | 2-layer & 4-layer PCB data model (`In1.Cu`/`In2.Cu` `CopperZone` planes), 26 JEDEC/IPC-7351 packages, MST + Lee-wavefront auto-router, cross-board connector verifier, DRC, connectivity, RS-274X Gerber X2 / Excellon emitter + self-verifier, KiCad 8 round-trip codec. | Yes (`reaches none`, zero alloc) |
| `electrical` | `source/electrical/` | `power_tree.omg`, `dc_solver.omg`, `network.omg`, `contacts.omg` | Multi-rail DC/DC & LDO power tree solver (`SRC_AA_2X`/`4X`, `SRC_LIION_1S`, `SRC_USB_5V`; `TOPO_BUCK`/`BOOST`/`INVERTING`/`LDO`/`LED_DRIVER`) with junction thermal estimation ($T_j$), runtime, and brownout flags; nodal DC solver & protected battery contacts. | Yes (`reaches none`, zero alloc) |
| `fabrica_rendering` | `source/rendering/` | `mesh_packet.omg`, `kinematics.omg`, `mesh_scene.omg`, `mesh_render.omg`, `pcb_texture.omg`, `primitives.omg`, `math3d.omg` | Binary GPU triangle-mesh PBR contract (`MeshVertex` 40 B, `PartMatrix` 80 B, `MeshUniforms` 320 B), depth-8 cycle-safe parent-child `mat4` kinematics, CPU depth-buffered PBR + ray-mesh picker, live RGBA8 3D PCB surface texture baker (`MAT_PCB_TEXTURED`). | Yes (`reaches none`, zero alloc) |
| `fabrica_rendering_gpu` | `source/rendering/gpu/` | `mesh_pass.omg`, `mesh_shader.omg` | Native Metal 2-pass renderer over `CathedralOS/Gpu`: Pass 1 `1024×1024` depth shadow map (`render_shadow_pass`), Pass 2 `4× MSAA` Retina resolve (`begin_with_msaa_depth` + `record`), PCF 3×3 soft contact shadows, Display Optics (`IPS`/`AGB`/`DMG`/`OLED`), 2D UI overlay. | Native macOS Metal (`ForeignCodeExecution`) |
| `fabrica_headless` | `source/platform/headless/` | `studio_cli.omg`, `commands.omg`, `devices.omg`, `json.omg`, `png.omg`, `report.omg`, `snapshot.omg`, `verify_outputs.omg` | Library helpers (`png.omg`, `json.omg`, `report.omg`, `snapshot.omg` are `reaches none`) + standalone `fabrica-headless` CLI binary (`studio_build.omg`) for CI inspection, DFM, auto-routing, interconnect, STL/OBJ, PCB textures, and fab-pack verification. | Library: Yes (`reaches none`); CLI binary: Native host |
| `fabrica_inspector` | `source/distribution/desktop/` | `chrome.omg`, `pcb_view.omg`, `cart_bus_view.omg`, `fit_view.omg`, `trace_view.omg`, `wasm.html.in`, `studio_host.omg` | Reusable workbench UI chrome, 2D PCB viewer, cartridge bus inspector, turning/clamshell fit view, logic waveform analyzer, desktop Metal host scaffold (`studio_host.omg`), and zero-dependency WebGPU / WebGL 2 / Canvas browser template (`wasm.html.in`). | UI views: Yes (`reaches none`); `studio_host.omg`: Native host |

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
| `36..39` | `9` | `meta` | `u32` | Packed `part_id:8 \| (mat_flags:16 << 8) \| (group_id:8 << 24)`. |

Key material flags (`{fabrica_rendering}/primitives.omg`): `MAT_MATTE (1)`, `MAT_METAL (2)`, `MAT_PCB_MASK (4)`, `MAT_COPPER (8)`, `MAT_GLASS (16)`, `MAT_EMISSIVE (32)`, `MAT_SCREEN (64)`, `MAT_CUTAWAY (128)`, `MAT_XRAY (256)`, `MAT_ABS_PLASTIC (512)`, `MAT_GLACIER_SHELL (1024)`, `MAT_RUBBER (2048)`, `MAT_GOLD_ENIG (4096)`, `MAT_EPOXY_IC (8192)`, `MAT_BRUSHED_METAL (16384)`, `MAT_PCB_TEXTURED (32768)`.

### `PartMatrix` — 80 bytes (`20 × u32` = `5 × vec4`, `64 parts = 5,120 bytes`)

| Byte Offset | Words | Field | Type | Description |
| :--- | :--- | :--- | :--- | :--- |
| `0..63` | `0..15` | `model` | `[f32; 16]` | Column-major 4×4 world transform matrix (`col0=0..3, col1=4..7, col2=8..11, col3=12..15`) solved by `{fabrica_rendering}/kinematics.omg::solve_kinematics`. |
| `64..79` | `16..19` | `flags_pad` | `[u32; 4]` | `[state_flags, parent_part, 0, 0]` where `state_flags` is a bitmask of `PART_STATE_HIDDEN (1)`, `PART_STATE_EMISSIVE (2)`, `PART_STATE_HIGHLIGHT (4)`, `PART_STATE_TRANSLUCENT (8)`. |

### `MeshUniforms` — 320 bytes (`80 × u32` = `20 × vec4`)

| Byte Offset | Words | Field | Type | Description |
| :--- | :--- | :--- | :--- | :--- |
| `0..15` | `0..3` | `magic, version, flags, cut_axis` | `4 × u32` | `magic = 0x464D5348` (`"FMSH"`, `0` disables 3D pass in 2D views); `version = 2`; `flags` bitmask: `HAS_SCREEN (1)`, `XRAY (2)`, `CUTAWAY (4)`, `CUTAWAY_KEEP_LESS (8)`, `HAS_UI (16)`, `HAS_SHADOWS (32)`, `HAS_PCB_TEX (64)`. |
| `16..79` | `4..19` | `view_proj` | `[f32; 16]` | Column-major perspective View-Projection matrix (NDC Z ∈ `[0, 1]`), optionally sub-rect mapped via `pack_uniforms_subrect`. |
| `80..95` | `20..23` | `cam_pos` | `[f32; 4]` | `[eye.x, eye.y, eye.z, cutaway_plane]`. |
| `96..111` | `24..27` | `viewport_wh_flags` | `[f32; 4]` | `[width, height, xray_alpha, explode_factor]`. |
| `112..127` | `28..31` | `light_dir` | `[f32; 4]` | `[lx, ly, lz, shadow_bias]` (normalized direction toward key light). |
| `128..143` | `32..35` | `selected_part_hover_part` | `[u32; 4]` | `[selected_part, hover_part, bg_top_rgb24, bg_bottom_rgb24]`. |
| `144..159` | `36..39` | `screen_params` | `[f32; 4]` | `[brightness, subpixel_strength, powered (0/1), lcd_aspect]`. |
| `160..175` | `40..43` | `screen_dims` | `[u32; 4]` | `[screen_w, screen_h, opaque_draw_count, display_profile]` (`DISPLAY_IPS=0`, `DISPLAY_AGB_REFLECTIVE=1`, `DISPLAY_DMG_OLIVE=2`, `DISPLAY_OLED=3`). |
| `176..239` | `44..59` | `light_vp` | `[f32; 16]` | Column-major orthographic directional shadow-map View-Projection matrix from `build_light_view_proj`. |
| `240..319` | `60..79` | `reserved` | `[u32; 20]` | `reserved[0] = translucent_draw_count`, `reserved[1..19] = 0`. |

### `source/distribution/desktop/wasm.html.in` Export Contract

`wasm.html.in` auto-detects the Wave 1C Mesh GPU path when `gpu_set_active`, `mesh_uniforms_ptr`, `mesh_parts_ptr`, `mesh_verts_ptr`, and `mesh_indices_ptr` are exported, running **WebGPU** (with 4× MSAA + 1024×1024 PCF shadows + 3D PCB texture) with automatic fallback to **WebGL 2** and **Canvas 2D software**.

| Wasm Export | Signature | Role |
| :--- | :--- | :--- |
| `session_bytes`, `width`, `height`, `max_width`, `max_height` | `() -> u64/u32` | Memory sizing & initial/max viewport bounds. |
| `boot`, `resize`, `paint` | `(state, ...) -> void/u32` | Session init, resize, and RGBA8 UI/software paint (clears 3D viewport alpha to `0` when GPU active). |
| `button`, `motion`, `cancel`, `scroll`, `key` | `(state, ...)` | Pointer, drag, wheel, and keyboard routing. |
| `gpu_set_active` | `(state, active: u32)` | Enables/disables GPU pass (switches `paint` between alpha-0 overlay and CPU rasterizer). |
| `mesh_uniforms_ptr` | `(state) -> u32` | Pointer to 320-byte `MeshUniforms` (`magic == 0x464D5348` when 3D view is active). |
| `mesh_parts_ptr` | `(state) -> u32` | Pointer to 5,120-byte `[PartMatrix; 64]` buffer updated every frame. |
| `mesh_verts_ptr`, `mesh_verts_count` | `(state) -> u32` | Pointer to `[MeshVertex]` (`count * 40` bytes) and vertex count. |
| `mesh_indices_ptr`, `mesh_opaque_count`, `mesh_xray_count`, `mesh_trans_count` | `(state) -> u32` | Pointer to concatenated `[opaque \| xray \| trans]` `u32` indices and per-bucket index counts. |
| `mesh_generation` | `(state) -> u32` | Monotonic generation counter; bump only when static vertex/index buffers change. |
| `mesh_pcb_tex_ptr`, `mesh_pcb_tex_w`, `mesh_pcb_tex_h`, `mesh_pcb_tex_gen` | `(state) -> u32` | Optional 3D baked PCB RGBA8 texture pointer, dimensions, and generation counter (bump when `net_high_mask` changes). |
| `gpu_screen_ptr`, `gpu_screen_len` | `(state) -> u32` | Optional live BGR555 framebuffer buffer for `MAT_SCREEN` display surfaces. |
| `export_ptr`, `export_len`, `export_name_ptr`, `export_name_len`, `export_clear` | `(state) -> u32/u64` | Optional in-memory `.3mf` / `.stl` / `gerbers.zip` browser download trigger. |

---

## 3. End-to-End Consumer Recipes

### Recipe 1: Sculpted Multi-Cutout Shell + Folding Barrel Hinge + DFM & 3D Export

Use `profiles.omg`, `loft.omg`, `hinge.omg`, `normals.omg`, `dfm_print.omg`, and `plate_3mf.omg` / `stl.omg` / `obj.omg`:

```omega
use {geometry}/profiles.omg;
use {geometry}/loft.omg;
use {geometry}/hinge.omg;
use {geometry}/normals.omg;
use {geometry}/dfm_print.omg as dfm;
use {fabrica_manufacturing}/plate_3mf.omg;
use {fabrica_manufacturing}/stl.omg;
use {fabrica_manufacturing}/obj.omg;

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

// 2. Attach mating barrel-hinge knuckles (even knuckles on base, odd on lid) + heat-set bosses.
let ok_hinge: bool8 = |hinge|::append_barrel_hinge_knuckles(0, 42300, 11500, 68000, 4200, 1800, 5u32, false, 300, 20u32, @mutable verts[..], @mutable idx[..], @mutable cur);
|normals|::recompute_smooth_normals(@mutable verts[..], cur.vcount, @idx[..], cur.icount, 0.743f32);

// 3. Verify printability under FDM (1.2 mm wall, 45 deg overhang) & SLA (0.8 mm wall) rules.
let rep_fdm: |dfm|::PrintDfmReport = |dfm|::check_print_dfm(@verts[..], cur.vcount, @idx[..], cur.icount, |dfm|::fdm_rules());
let rep_sla: |dfm|::PrintDfmReport = |dfm|::check_print_dfm(@verts[..], cur.vcount, @idx[..], cur.icount, |dfm|::sla_rules());

// 4. Export verified binary STL, Wavefront OBJ, or auto-nested multi-part 3MF build plate.
mutable stl_out: [u8; 262144];
let stl_len: u64 = |stl|::write_binary_stl(@verts[..], cur.vcount, @idx[..], cur.icount, "AGS-101 Base Shell (mm)", @mutable stl_out[..]);
let stl_ok: bool8 = |stl|::verify_binary_stl(@stl_out[..stl_len]);
```

### Recipe 2: 4-Layer Auto-Routed PCB + Cross-Board Interconnect + 13-File JLCPCB Fab-Pack

Use `board.omg`, `packages.omg`, `router.omg`, `interconnect.omg`, `gerber_verify.omg`, and `fab_pack.omg`:

```omega
use {fabrica_pcb}/board.omg as pcb;
use {fabrica_pcb}/packages.omg as pkg;
use {fabrica_pcb}/router.omg;
use {fabrica_pcb}/interconnect.omg as ic;
use {fabrica_pcb}/gerber.omg;
use {fabrica_pcb}/gerber_verify.omg as gv;
use {fabrica_pcb}/layouts.omg;
use {fabrica_manufacturing}/fab_pack.omg;

// 1. Build a 4-layer board (`layer_count = 4`, inner GND/PWR CopperZones) & auto-route all nets.
mutable sp_board: |pcb|::Board = |layouts|::ags_sp_unrouted_pcb();
let r_rep: |router|::RouteReport = |router|::route_board(@mutable sp_board, |router|::default_route_config());
// r_rep.all_connected && r_rep.drc_clean == true

// 2. Verify cross-board mating (e.g. Mainboard J2 <-> Cartridge EDGE1 voltage & net alignment).
let hh: |pcb|::Board = |layouts|::handheld_pcb();
let cart: |pcb|::Board = |layouts|::cartridge_pcb(|layouts|::CART_SAVE_FLASH128, true);
let link: |ic|::BoardLink = |ic|::agb_cartridge_link();
let ic_rep: |ic|::InterconnectReport = |ic|::verify_board_link(@hh, @cart, @link);

// 3. Audit RS-274X Gerber X2 + Excellon drill output and stream 13-file 4-layer JLCPCB ZIP.
mutable gbr_buf: [u8; 65536];
let n_top: u64 = |gerber|::emit_gerber_top(@sp_board, @mutable gbr_buf[..]);
let audit_top: |gv|::GerberAudit = |gv|::verify_gerber(@gbr_buf[..n_top]);

mutable zip_buf: [u8; 524288];
let zip_len: u64 = |fab_pack|::write_gerber_zip(@sp_board, @mutable zip_buf[..]); // 13 files for 4L, 11 for 2L
```

### Recipe 3: Multi-Rail Power & Thermal Simulation

Use `{electrical}/power_tree.omg` (includes built-in presets `dmg01_power_tree`, `agb001_power_tree`, `ags101_power_tree`, or build custom trees with `empty_power_tree`, `add_rail`, `add_load`):

```omega
use {electrical}/power_tree.omg as pt;

// Evaluate a 1S Li-Ion folding handheld (AGS-101: 3.3V Buck, 1.8V LDO, 12V LED Backlight Boost)
// at 80% battery SoC and 25.0 C ambient (250 deci-degC).
let tree: |pt|::PowerTree = |pt|::ags101_power_tree(80u32, true, true);
let rep: |pt|::PowerTreeReport = |pt|::solve_power_tree(@tree, 250);
// Check: rep.all_rails_ok, rep.thermal_ok, rep.max_tj_dc (<= 850 = 85.0 C),
//        rep.runtime_min, rep.total_power_mw, rep.brownout
```

### Recipe 4: Parent-Child `mat4` Kinematics + 3D Textured PCB + Shadows + 4× MSAA + Display Optics

Use `kinematics.omg`, `pcb_texture.omg`, `mesh_packet.omg`, `mesh_scene.omg`, `mesh_render.omg`, and (on native macOS) `mesh_pass.omg`:

```omega
use {fabrica_rendering}/mesh_packet.omg as mp;
use {fabrica_rendering}/mesh_scene.omg as ms;
use {fabrica_rendering}/pcb_texture.omg as pcb_tex;
use {fabrica_rendering_gpu}/mesh_pass.omg;

// 1. Configure folding clamshell parent-child hierarchy:
//    Screen (part 4) & Lid Bezel (part 3) are children of Lid Shell (part 2) pivoting at hinge axis Y=4.23, Z=1.15.
|ms|::set_part_parent(@mutable scene, 3u32, 2u8);
|ms|::set_part_parent(@mutable scene, 4u32, 2u8);
|ms|::set_part_pose(@mutable scene, 2u32, 0.0, 0.0, 0.0, 0.0, 4.23, 1.15, lid_angle_rad, 0.0, 0.0, 0u32);
|ms|::set_display_profile(@mutable scene, |mp|::DISPLAY_IPS); // or DISPLAY_DMG_OLIVE / DISPLAY_AGB_REFLECTIVE / DISPLAY_OLED
|ms|::set_shadows_enabled(@mutable scene, true);
|ms|::set_has_pcb_texture(@mutable scene, true);
|ms|::resolve_kinematics(@mutable scene); // populates scene.part_mats[0..64]

// 2. Bake live 512x256 RGBA8 3D PCB texture whenever net_high_mask changes (assign MAT_PCB_TEXTURED to PCB surface quads).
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

### Recipe 5: Headless CLI Verification Workflow (`fabrica-headless`)

Build the pure-Omega headless CLI with `make fabrica-headless` (outputs `build/fabrica-headless`) or run the complete CI verification suite with `make test-headless`:

```sh
# 1. Structured JSON device inspection (PCB, DRC, connectivity, DC solver, power, fit, assembly)
build/fabrica-headless inspect flashlight > build/headless_out/flashlight.json
build/fabrica-headless inspect handheld   > build/headless_out/handheld.json

# 2. 3D print DFM checks (FDM + SLA wall, overhang, bed fit, manifold, volume_mm3)
build/fabrica-headless dfm-check flashlight
build/fabrica-headless dfm-check handheld
build/fabrica-headless dfm-check ags_sp

# 3. 4-layer auto-routing + DRC + connectivity + KiCad 8 export
build/fabrica-headless auto-route ags_sp build/headless_out/ags_sp_routed.kicad_pcb
build/fabrica-headless kicad-check build/headless_out/ags_sp_routed.kicad_pcb

# 4. Cross-board 32-pin interconnect check (handheld <-> cartridge)
build/fabrica-headless interconnect-check

# 5. Verified binary STL, Wavefront OBJ, 3D PCB texture PNGs, and 2L (11-file) / 4L (13-file) JLCPCB ZIPs
build/fabrica-headless stl flashlight build/headless_out/flashlight.stl
build/fabrica-headless obj handheld   build/headless_out/handheld.obj
build/fabrica-headless pcb-tex ags_sp build/headless_out/ags_sp_pcb_tex.png
build/fabrica-headless fab-pack ags_sp build/headless_out/ags_sp_gerbers.zip
```
