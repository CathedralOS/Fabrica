# 3D rendering architecture

[Workbench](workbench.md) · [Physical design](physical_design.md) · [Simulation](simulation.md)

`fabrica_rendering` provides a deterministic analytic 3D renderer and ray picker shared across Fabrica's native, headless, and WebAssembly workbenches. It supports both a **pure-Omega CPU software backend** (the deterministic reference oracle and headless renderer) and a **hardware-accelerated GPU backend contract** (live **WebGPU** in the browser today, plus a binary-compatible contract for native **Vulkan** and **Metal**).

## Design goals

1. **API stability**: Existing `math3d.omg`, `primitives.omg`, `scene.omg`, and `render.omg` public types and machines (`Scene`, `add_box`, `add_hollow_box`, `add_tube`, `add_frustum`, `add_screen`, `add_pcb_primitives`, `trace`, `pick`, `render_rgba`, `render_rgba_u32`) remain unchanged.
2. **Zero-copy GPU upload**: The entire 3D frame state packs into a constant-size, 16-byte aligned `GpuFramePacket` (`12,416` bytes) that uploads directly from Wasm linear memory or native RAM via a single buffer write.
3. **Exact analytic parity**: CPU and GPU backends share identical primitive equations (`PRIM_BOX`, `PRIM_HOLLOW_BOX`, `PRIM_TUBE`, `PRIM_CONE_TUBE`, `PRIM_SCREEN`), cutaway planes, explode vectors, X-ray shells, two-light studio Blinn-Phong shading, live BGR555 screen texturing, and selection highlighting.
4. **Single-pass UI compositing**: 2D workbench panels and overlays remain pure-Omega software-rendered RGBA8; the GPU clears no UI chrome and composites the 3D viewport underneath transparent viewport pixels (`alpha = 0`) in one fullscreen pass.
5. **Graceful fallback**: Software-only Wasm builds and browsers without WebGPU fall back transparently to Canvas 2D `putImageData` with zero application changes.

## Unified backend dispatch (`source/rendering/backend.omg`)

### Backend modalities

| Constant | Value | Role |
| --- | --- | --- |
| `BACKEND_SOFTWARE` | `0u32` | Deterministic pure-Omega CPU raytracer (reference oracle & headless testing) |
| `BACKEND_WEBGPU` | `1u32` | WebGPU WGSL analytic raytracer + single-pass UI compositor |
| `BACKEND_VULKAN` | `2u32` | Native Vulkan SPIR-V compute/fragment contract |
| `BACKEND_METAL` | `3u32` | Native Metal MSL fragment/compute contract |

### Public machines

- `packet_bytes() -> u64`: Returns `size_of::<GpuFramePacket>()` (`12416`).
- `pack_frame(scene, pose, vx, vy, vw, vh, screen_w, screen_h, out) -> bool8`: Converts camera basis (`|m3|::camera_rays`), scene flags, and active primitives (`0..scene.count`) from `f64` into `f32` inside `GpuFramePacket`. Rejects zero-sized viewports.
- `clear_viewport_alpha(dst_rgba, stride_bytes, vx, vy, vw, vh) -> bool8`: Clears only the `(vx, vy, vw, vh)` sub-rectangle to transparent `(0, 0, 0, 0)` while leaving surrounding 2D UI pixels untouched.
- `render_scene(backend, scene, pose, screen_pixels, screen_w, screen_h, dst_rgba, dst_stride_bytes, vx, vy, vw, vh, coarse, gpu_out) -> bool8`:
  - When `backend == BACKEND_SOFTWARE`: dispatches directly to `|render|::render_rgba(...)`.
  - When `backend != BACKEND_SOFTWARE`: validates and clears viewport alpha via `clear_viewport_alpha(...)`, then packs `gpu_out` via `pack_frame(...)`, skipping all CPU raytracing.

## `GpuFramePacket` binary layout

All structs use 4-byte (`u32` / `f32`) fields in declaration order with explicit padding to 16-byte boundaries (`vec4<u32>` / `vec4<f32>`). This produces identical byte offsets across Omega (native & wasm32), WGSL (`storage` and `uniform`), GLSL/SPIR-V (`std140` / `std430`), and Metal Shading Language (MSL).

- **Packet magic**: `GPU_PACKET_MAGIC = 0x46475055u32` (`"FGPU"`)
- **Packet version**: `GPU_PACKET_VERSION = 1u32`
- **Total size**: `128 + 128 × 96 = 12,416` bytes

### `GpuHeader` (128 bytes, offset `0`)

| Offset | WGSL Member | Omega Fields (`4 × 4` bytes) | Notes |
| --- | --- | --- | --- |
| `0` | `meta0: vec4<u32>` | `magic`, `version`, `prim_count`, `flags` | `prim_count <= 128` |
| `16` | `viewport: vec4<u32>` | `vx`, `vy`, `vw`, `vh` | 3D sub-rect in window pixels |
| `32` | `scene_cfg: vec4<u32>` | `cut_axis`, `selected_part_id`, `bg_top`, `bg_bottom` | `0x00RRGGBB` colors |
| `48` | `screen_cfg: vec4<u32>` | `screen_w`, `screen_h`, `screen_backlight`, `reserved0` | `screen_backlight` in `0..255` |
| `64` | `eye_focal: vec4<f32>` | `eye_x`, `eye_y`, `eye_z`, `focal` | Perspective camera eye + focal length |
| `80` | `right_cut: vec4<f32>` | `right_x`, `right_y`, `right_z`, `cut_plane` | Camera right axis + cutaway coordinate |
| `96` | `up_explode: vec4<f32>` | `up_x`, `up_y`, `up_z`, `explode_amount` | Camera up axis + explode scalar |
| `112` | `back_xray: vec4<f32>` | `back_x`, `back_y`, `back_z`, `xray_alpha` | Camera back axis + X-ray shell opacity |

#### `GpuHeader.flags` bits

| Constant | Bit | Meaning |
| --- | --- | --- |
| `GPU_FLAG_CUTAWAY` | `0` (`1u32`) | Cutaway half-space slicing enabled |
| `GPU_FLAG_CUTAWAY_KEEP_LESS` | `1` (`2u32`) | Keep coordinates `<= cut_plane` (else `>= cut_plane`) |
| `GPU_FLAG_XRAY` | `2` (`4u32`) | Two-layer X-ray translucent shell pass enabled |
| `GPU_FLAG_HAS_SCREEN` | `3` (`8u32`) | Live screen framebuffer bound (`screen_w > 0 && screen_h > 0`) |

### `GpuPrimitive` (96 bytes each, `primitives[0..128]` starting at offset `128`)

| Offset | WGSL Member | Omega Fields (`4 × 4` bytes) | Notes |
| --- | --- | --- | --- |
| `0` | `meta0: vec4<u32>` | `kind`, `part_id`, `color`, `material` | Matches `primitives.omg` constants |
| `16` | `meta1: vec4<u32>` | `axis`, `pad0`, `pad1`, `pad2` | `AXIS_*` or `FACE_*` |
| `32` | `geom0: vec4<f32>` | `x0`, `y0`, `z0`, `x1` | Bounds / revolved axis & center |
| `48` | `geom1: vec4<f32>` | `y1`, `z1`, `p0`, `p1` | Bounds / radii / wall / backlight / cutout |
| `64` | `geom2: vec4<f32>` | `p2`, `p3`, `p4`, `pad3` | Cutout / sub-UV parameters |
| `80` | `explode: vec4<f32>` | `ex`, `ey`, `ez`, `pad4` | Per-primitive explode displacement |

## WebGPU browser host (`source/distribution/desktop/wasm.html.in`)

The thin Wasm host feature-detects optional GPU exports alongside `navigator.gpu`:

| Optional Wasm Export | Signature | Purpose |
| --- | --- | --- |
| `gpu_set_active` | `(state, active: u32)` | Toggle workbench backend (`1` = `BACKEND_WEBGPU`, `0` = `BACKEND_SOFTWARE`) |
| `gpu_packet_ptr` | `(state) -> u32` | Linear-memory byte pointer to `GpuFramePacket` |
| `gpu_packet_len` | `(state) -> u32 / u64` | Packet byte length (`12416`) |
| `gpu_screen_ptr` | `(state) -> u32` *(optional)* | Linear-memory pointer to live BGR555 `u16` LCD buffer |
| `gpu_screen_len` | `(state) -> u32 / u64` *(optional)* | Screen buffer byte (or pixel) length |

When both `navigator.gpu` and the core exports are present:

1. `app.boot(state)` runs first, then WebGPU compiles the WGSL pipeline and creates three bindings in `@group(0)`:
   - `@binding(0)`: `var<storage, read> packet: GpuFramePacket` (`12,416` bytes)
   - `@binding(1)`: `var<storage, read> screen_words: array<u32>` (raw little-endian BGR555 `u16` pairs, zero CPU unpack)
   - `@binding(2)`: `var ui_tex: texture_2d<f32>` (`rgba8unorm` full-window 2D UI surface)
2. `app.gpu_set_active(state, 1)` activates `BACKEND_WEBGPU` in Omega so `paint` skips CPU raytracing and clears only the 3D viewport sub-rect to transparent.
3. Each painted frame uploads `ui_tex`, `packetBuf`, and (when non-empty) `screenBuf`, then draws one fullscreen triangle (`draw(3)`).
4. In the fragment shader, pixels outside `(vx, vy, vw, vh)` or with opaque UI (`ui.a >= 0.999`) return `ui.rgb` immediately without tracing rays. Transparent/translucent pixels inside `(vx, vy, vw, vh)` execute the analytic raytracer and composite `mix(scene_rgb, ui.rgb, ui.a)`.
5. If WebGPU initialization fails, shader compilation reports an error, or `device.lost` fires at runtime, the host swaps in a fresh `<canvas>` with a `'2d'` context, calls `app.gpu_set_active(state, 0)`, and continues seamlessly on the pure-Omega CPU renderer.

## Native Vulkan & Metal integration

Native desktop hosts plug into the exact same binary contract without altering `fabrica_rendering`:

- **Vulkan (`BACKEND_VULKAN`)**: Bind `GpuFramePacket` as a `readonly buffer` SSBO (`std430`) and `screen_words` as a `uint[]` SSBO, upload `ui_tex` as `VK_FORMAT_R8G8B8A8_UNORM`, and compile the identical analytic raytracer shader (via Naga/Tint/glslang to SPIR-V) into a fullscreen graphics pass or compute shader writing the swapchain image.
- **Metal (`BACKEND_METAL`)**: Map `GpuFramePacket` (`constant GpuFramePacket&` or `device const GpuFramePacket&`) using `uint4` and `float4` fields (`sizeof == 12416`), bind `screen_words` (`device const uint*`) and `ui_tex` (`texture2d<float>` in `MTLPixelFormatRGBA8Unorm`), and dispatch the fullscreen triangle render pass into the `CAMetalLayer` drawable.

Because the CPU raytracer (`BACKEND_SOFTWARE`) and ray picker (`|render|::pick`) evaluate the same scene definition in Omega, picking remains exact regardless of which backend presents pixels, and headless CI tests continue to verify geometry, shading, and picking deterministically without requiring a GPU.
