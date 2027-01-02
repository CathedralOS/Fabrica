# 3D PBR Rendering & PCBA Mesh (`source/rendering/`)

Start at `build.omg` or choose the operation below.

| Door | Purpose | Modules |
| --- | --- | --- |
| [`core/`](core/) | 3D math, kinematic transforms, abstract scene & backend driver | `math3d.omg`, `kinematics.omg`, `scene.omg`, `backend.omg`, `render.omg` |
| [`mesh/`](mesh/) | Mesh scenes, GPU vertex/uniform packets, X-Ray partitioning, CPU PBR rasterizer | `mesh_scene.omg`, `mesh_packet.omg`, `mesh_partition.omg`, `mesh_render.omg`, `mesh_light.omg`, `mesh_shade_util.omg`, `primitives.omg` |
| [`artwork/`](artwork/README.md) | Physical outer-layer copper and solder mask, multi-board UV mapping | [copper.omg](artwork/copper.omg), [atlas.omg](artwork/atlas.omg) |
| [`parts/`](parts/) | Procedural 3D IC/passive/connector/PCBA meshes, baked PCB textures, C² cable tubes | `parts_3d.omg`, `parts_connectors_3d.omg`, `parts_hardware_3d.omg`, `pcba_mesh.omg`, [package_mount.omg](parts/package_mount.omg), [quad_flat_pack.omg](parts/quad_flat_pack.omg), [`profile_board.omg`](parts/profile_board.omg), `pcb_texture.omg`, `cable_emit.omg`, [tube_sweep.omg](parts/tube_sweep.omg) |
| [`packages/`](packages/README.md) | Seated surface packages with explicit land checks | [Raised SMT lands](packages/README.md#solid-surface-lands), [polarised aluminium cans](packages/electrolytic.omg), [CanTests](packages/electrolytic_test.omg) |
| [`studio/`](studio/README.md) | Assembly isolation, ray-traced inspection, vector marks and a shared CRT prop | [isolation.omg](studio/isolation.omg), [study.omg](studio/study.omg), [scene_trace.omg](studio/scene_trace.omg), `decal_font.omg`, `decal_mesh.omg`, `studio_crt.omg` |
| [`gpu/`](gpu/) | Native Metal & shared WGSL/GLSL shader generators | `metal_renderer.omg`, `mesh_shader.omg`, `web_shaders.omg`, ... |
| [`diagnostics/`](diagnostics/) | Camera registration, silhouettes, depth and curvature inspection | [`registration.omg`](diagnostics/registration.omg), `rimcheck.omg`, `zebra_diag.omg`, `diag_mesh.omg` |
| [`tests/`](tests/) | Pure-Omega rendering & depth-shading tests | `backend_test.omg`, `mesh_test.omg`, `pcba_test.omg`, `render_test.omg`, `shading_depth_test.omg` |

## Select a surface

Use [`MAT_MATTE`](mesh/primitives.omg) for plain ink or another uniform dielectric. Its value is zero, the unflagged base. Combine it with visibility flags such as `MAT_XRAY`. Use `MAT_WOOD_SATIN` for a grain finish.

Older source declared both names as 1. Mesh packets still use bit 0 for satin wood in the CPU, Metal, WebGPU and WebGL 2 renderers. Rebuild any modules that emitted the old matte alias, including embedded Wasm. Old packets cannot distinguish the two names. To preserve an intentional wood finish select `MAT_WOOD_SATIN` explicitly. Test that bit for grain. A bitwise test of `MAT_MATTE` always returns zero.

## Mount printed stock

[adhesive.border](parts/adhesive.omg) places the edge wall and two end caps against the bed at local Z = 0. Fill the remaining rectangular field once with `adhesive.patch` for each run of the [approved print plan](../manufacturing/README.md#print-and-cut-a-planar-label). All faces sit at the combined film and adhesive thickness. No triangles are emitted for the hidden adhesive bond. Use the host's part ID, local frame, material range and matching index buffer. Check [FilmTests](tests/adhesive_test.omg) for a substrate that hides in the X-ray pass.

## Reuse identical render vertices

Before scene placement, use [vertex_reuse.index_corners](mesh/vertex_reuse.omg) on the flat triangle list from [solid_to_loft_mesh](../geometry/solid_kernel/export/solid_export.omg) when the unshared corners could exceed scene capacity. Supply the finished cursor, local vertices and an index array with space for three words per corner. The first third starts with identity indices. The remaining two words per corner are scratch. The pass keeps the first occurrence of each bit-identical position, normal and UV tuple. Triangle order and index count survive. The operation rejects indexed, incomplete, overflowed or undersized inputs before editing the arrays.

Run [vertex_reuse.compact](mesh/vertex_reuse.omg) after finishing any edits that address vertices by offset. Supply the live scene, vertex array, all three index buckets and temporary storage of at least one word per original vertex plus one cache word for a nonempty scene. Reuse the GPU index staging buffer before packing. Up to 65,536 extra words improve locality. A collision only evicts a candidate. The pass compares all ten words, including UVs and normal bits. It validates index spans before the first edit, remaps the three buckets in place and updates `vcount`. It preserves primitive order and does not change CAD seams or merge nearby coordinates.

For staged assembly, capture `vertex_reuse.prefix` after a completed stage. Pass it to `since` after appending the next group. This checks both index ranges but hashes and rewrites only the appended group. Earlier vertex references remain valid. Complete pose transforms that rely on emitter offsets before taking the prefix. See [append coverage](tests/coverage_test.omg).

Repack GPU indices after the pass. Measure the one-time cost at build or boot, the active packet size and the per-frame vertex count separately. See [VertexReuseTests](tests/mesh_test.omg).

## Assembled lighting

Provide the material swatch and PCB albedo as sRGB values. The [mesh shader](mesh/mesh_light.omg) converts the swatch to linear RGB before evaluating reflectance, adds the light terms, tone maps and encodes for a display-referred framebuffer. The screen, light emitters and UI overlays have their own display paths. Keep the mesh target and the albedo sampler free of automatic sRGB conversion. The channel fits approximate the IEC 61966-2-1 transfer curves with maximum absolute errors below 0.00002 for decoding and 0.00006 for encoding on 100001 equally spaced samples in [0,1]. [Tests](tests/shading_depth_test.omg) cover the toes, gray examples and all 256 gray levels. Recheck both directions and compare the CPU result with Metal and the web shaders when changing the transfer.

For two opaque parts with [FCAD v4 visibility](../platform/headless/solid/README.md#local-visibility-for-real-time-views), register their IDs with [pair_visibility](core/kinematics.omg) on `scene.visibility_mate` after initializing the scene. Check the return value. Resolve the pose after changing a joint or the visibility flags. Declared pairs use the seated samples only when their matrices coincide and the view is opaque and uncut. The solo samples apply when the halves separate or a mate is hidden. This assumes both parts share the rest frame. A component with its own two FCAD v4 planes can use [visibility_against](core/kinematics.omg) to follow a cover that already has a different reference. Supply the component ID first and its blocker second. Several components can follow a cover independently. Each component can track only one blocker. This uses the existing mate table and pose flags.

For several solids that always share a single transform, register the part ID once with [visibility_within](core/kinematics.omg). For example, a stamped contact and an insulator can move together when the assembly is removed. Supply the extra insulator geometry to the contact's seated bake. The isolated channel is selected when the housing is revealed by X-ray, cutaway or transparency. A rigid group cannot register a second opposing part.

Additional blockers in the bake stay in their registered pose for lighting, including during small key motions.

The [emitter](mesh/cad_emit.omg) stores both channels in the unused UV fields of untextured FCAD vertices and sets group 15. Reserve that group for these samples on paired parts. The CPU, Metal, WGSL and GLSL vertex stages select a channel before interpolation. Packet sizes and draw counts stay unchanged. Compare the result with a [full assembly trace](studio/README.md) at rest and through the motion range. See the [pose tests](tests/shading_depth_test.omg).

## Omit covered triangles in a closed view

Use [partition_with_interior](mesh/mesh_partition.omg) at mesh build time. Supply one half-open `OpaqueRange` per participating part ID, in source opaque index units. Use `[0, scene.opaque_icount)` for the whole part or record the start and end of one enclosed group as the parts are emitted. Empty entries leave the part unchanged. Only complete, plain opaque triangles with the same part on all three vertices enter the optional suffix. The original [partition_scene_indices](mesh/mesh_partition.omg) keeps its order and API.

Retain the returned `Interior` with that mesh generation. After filling the uniforms, call `set_interior_hidden` with the current pose decision before packing. It varies only the first colour count, word 65. The next offset, word 66, still bounds the full static draw for shadows. The [WebGPU and WebGL 2 host](../distribution/desktop/web/scene3d_mesh_gpu.js) reads the colour count on every frame. Keep the index upload and mesh generation fixed. Ship the host together with its producer.

The caller must qualify coverage. Compare full and shortened draws with real controls, apertures, transparent surfaces and multisampling. Keep the full draw in untested views or states, including any opened enclosure. X-ray and cutaway automatically retain the full range. The helper leaves CPU geometry, selection, sectioning and manufacturing outputs intact. See [the partition and fallback tests](tests/coverage_test.omg).

The partitioner classifies every triangle, then copies adjacent runs to their draw ranges in source order. It records up to 32 runs per input stream in 1,536 bytes total. Additional triangles use the same classifier directly during output. A short output buffer receives only whole triangles and disables the optional interior reduction. The [coverage tests](tests/coverage_test.omg) exercise alternating materials beyond the cache and a truncated run.

## Light a neutral indicator from a coloured source

Keep the unpowered surface colour on the mesh. Set [PartJoint.emission_rgb](core/kinematics.omg) to the source display colour as `0xRRGGBB` and toggle [PART_STATE_EMISSIVE](mesh/mesh_packet.omg) in the joint flags before resolving the scene. Leave the source at zero to use the original vertex colour in either state. If a light guide disconnects from its source, turn off the receiving part independently. Power and colour stay local to each joint. Only visibility propagates through the parent chain.

While powered, the resolver writes the alternate colour to word 18 of the 20-word part record. The CPU, Metal, WebGPU and WebGL vertex stages select it as emission input without changing vertex alpha, geometry or packet size. This models display state. Transmission, light loss and measured luminance remain separate optical design inputs. See [ShadingDepthTests](tests/shading_depth_test.omg).

## Mount a known package

1. Make a board frame with [pcba_mesh.board_frame](parts/pcba_mesh.omg). Its origin is the lower left corner of the bottom face.
2. Call [profile_board.emit_board](parts/profile_board.omg) to cut the validated substrate.
3. Supply a [package_mount.Pattern](parts/package_mount.omg) with the footprint ID, mechanical face (`ABOVE` or `BELOW`) and exact counts of surface contacts, plated terminals and nonplated holes. A plated slot counts once. Pass this pattern and the same board frame to `package_mount.locate`. Reject a false `valid`. Routing vias cannot substitute for pins. Ambiguous pin numbers, missing or duplicated owners and surface pads on the wrong face fail the lookup.
4. Place the measured package at the returned frame. Both faces retain the board's X and Y axes. Multiply an outward distance by `outward` for local Z. A through-hole body can seat underneath artwork drawn on the top layer. Supply rotations, pin offsets and the mating shape from the design. Check the individual pin positions, drill fits and assembly stroke independently.

The legacy [pcba_mesh.emit_pcba_from_board](parts/pcba_mesh.omg) entry point delegates to `emit_legacy_pcba_from_board` for existing consoles. It places preset package previews by reference or component kind on a rectangular substrate. Its face and pin estimates are unsuitable as evidence for fit, aperture or PCB fabrication. Use the explicit procedure above for new products. The [mount tests](tests/board_texture_test.omg) cover both installation faces and rejection of an unowned via, a duplicate terminal and a duplicate footprint.

### Fit a rectangular QFP

Pass the board frame, board, footprint ID, [pattern and strip dimensions](../pcb/README.md#rectangular-quad-flat-packs) and part ID to [quad_flat_pack.emit](parts/quad_flat_pack.omg). Put the package on the upper face with pin one on the left of the bottom row. The resolver requires unique surface pin numbers and rejects plated substitutes, wrong layers, missing terminals and copper that cannot support every foot. The copper rectangles come from the placed board. The epoxy envelope and lead roots come from the package. No artwork needs to be drawn beneath the emitted pads.

For a package drawing with unequal spacing or absent pins, pass a pin-ordered array of [lead roots](../pcb/footprints/gullwing.omg) to [quad_flat_pack.registered](parts/quad_flat_pack.omg). Each root specifies a signed cardinal direction and its row coordinate along the package wall. The order starts at pin one. The count, face, direction, distance from corners, separation along each wall and supported contact area must agree before emitting. A missing lead in the drawing needs no substitute. A displaced pad cannot move the lead. For reduced designs label the depicted subset explicitly. Do not infer the unused pins from evenly spaced gaps.

The emitter assumes tin leads, ENIG lands and a rectangular epoxy envelope. Each lead uses two chords per bend with shared tangent normals. The cut flanks and ends stay sharp. Budget 24 vertices and 36 indices for the body, then 94 vertices and up to 222 indices per terminal including its uncut land. A fully bridged Ø0.30 mm via adds 24 vertices and 66 indices above the board. See [raised lands and plated bores](packages/README.md#drilled-lands) for the substrate and contact rules. Use [FormedLeadsTests](tests/pcba_test.omg) to check the winding, seating plane and index budget. The legacy package emitter keeps its original geometry.

## Bake the PCB preview

For static, metric copper on both board faces, use the [outer-layer artwork](artwork/README.md). The following older preview includes live signal overlays.

[pcb_texture.bake_pcb_texture](parts/pcb_texture.omg) and the [inspector](../distribution/desktop/views/pcb_view_layers.omg) use the same [DRC envelopes](../pcb/core/segments.omg) and [live net lookup](../pcb/core/signal_mask.omg). Specify each SMD pad, plated drill and slot in the board. The texture samples these shapes at texel centres. A missing land has no contact finish, even inside a named connector or button footprint. A nonplated hole has no annulus. Pin labels and reference outlines are annotations.

Choose texture dimensions that resolve the narrowest pad and annulus. Subpixel details may disappear. Traces have a minimum display width. The surface preview does not model plating thickness, mask apertures or poured copper. Mesh profiles and bores determine actual substrate removal. Use the CAM outputs for conductor inspection. Run [BoardTextureTests](tests/board_texture_test.omg) with `omega build --offline --compare-tests --group BoardTextureTests::run --psi-work-budget 900000000 source/rendering/build.omg`.

## Cut bores in a profiled board

For a dimensioned `Board`, call [profile_board.emit_board](parts/profile_board.omg). This uses the [CAM perimeter](../pcb/core/profile.omg), including edge cutouts and internal windows. Invalid contours fail before emission. Use `emit_drilled` with a counterclockwise point list in millimetres only when the profile is supplied independently of the board. `MECHANICAL` is the nonplated gauge, also available through `emit_substrate`. `COMPONENTS` adds owned pins and plated mounting slots. `ALL_DRILLS` also cuts ordinary routing vias. Slots follow the [tool endpoints](../pcb/core/board.omg), including oblique travel and half-micrometre midpoints. Offsets of the surrounding copper leave the cutting path unchanged. [BoardTextureTests](tests/board_texture_test.omg) checks the area removed, bore normals and exposed metal beside an inclined stroke. This mesh represents substrate removal only. Validate annuli, copper connectivity and plating separately.

Grow the cap from the milled boundary by connecting the nearest remaining drill or slot. Update these distances at each new rim. Connecting in netlist order can bridge straight across the next hole. The [pair regression](tests/pcba_test.omg) puts two aligned drills in both orders. Run `omega build --offline --compare-tests --group DrillCapTests::run source/rendering/build.omg` to exercise it.

Each bore adds its rim and two bridge occurrences to the triangulated profile. Use 32 rim points for mechanical drills. Plated tools up to 0.30, 1.00 and 1.35 mm use 8, 14 and 16 points respectively, each within 0.013 mm of the true radius. Larger tools use 32 points. A slot adds two tangent endpoints. The assembled ring must fit in [MAX_RING](../geometry/cad_ingest/step/earclip_2d.omg), currently 3072. Check the boolean result for unsupported contours, incomplete caps or overflow. Continue checking tool interference and drill-to-edge clearance separately.

## Finding visible parts in a capture

For a long-lens inspection, resolve the joints and place the assembly first. Call [scene_window](mesh/mesh_render.omg) with that scene, its uploaded vertex prefix and the final camera. Use the same window for `render_in_window` and [locate_in_window](diagnostics/coverage.omg). The former fixed 400 cm cutoff sliced through distant geometry. The window includes every transformed vertex and leaves a margin for numerical error and surface offsets. It keeps a 0.25 cm near limit. The independent [study pass](studio/study.omg) bounds primary rays by the largest eye-to-vertex radius, since oblique rays can travel farther than the axial depth. Its output depth is ray length. The extra vertex scan runs only for inspection.

Call [render_with_parts](mesh/mesh_render.omg) with one extra byte per pixel. The opaque pass records the part that won each depth test. Background is 255 and part 0 is valid. Translucent overlays retain the underlying ID. Pass an empty slice for colour and depth alone. [coverage.measure](diagnostics/coverage.omg) counts visible pixels by part and gives inclusive bounds and a first witness for each. Use `coverage.locate` with the same camera and depth buffer to estimate the point in scene coordinates. Recast an exact ray for dimensional measurements. The counter rejects reserved IDs and short maps. Compare the actual IDs in several views with the parts permitted to show in each pose. A missed subpixel gap or a different angle can still expose an internal part.

For a physical check that needs every triangle of a particular part and material, use [mesh_partition.select_indices](mesh/mesh_partition.omg) on each relevant bucket. It preserves index order and requires all three vertices to match the part and every requested material flag. Use a zero mask for every material on that part. Mixed membership, invalid indices, incomplete triangles or exhausted destination storage invalidate the result. A valid selection may be empty. Check the returned count before using the selected submesh for support or continuity tests.

## Cut a section through a mechanism

[section.render](diagnostics/section.omg) intersects closed oriented meshes with the XY plane of a right-handed frame in millimetres. The frame origin is the centre of the image. Supply positioned vertices, the active index range, millimetres per scene unit and row pitch. The RGBA image shows face colours. A red span indicates overlapping or reversed material. Check `valid` before using the image, then check `open_rows`, `reversed_rows` and `overlap_rows` separately. For example, [SectionTests](tests/section_test.omg) distinguishes flush contact from a 0.06 mm overlap even with a 0.5 mm pixel pitch.

The scan checks continuous horizontal intervals at row centres. It ignores winding excursions of 0.00002 mm or less to accommodate floating point roundoff and cannot catch features between rows. Choose several planes and offsets away from coincident faces. Apply part transforms before using the mesh. A valid image requires visible material, at most 4096 nonhorizontal segments and at most 512 crossings per row. Empty sections, malformed indices and capacity overflow fail the operation. Use solid or mesh interference checks for the complete volume and motion path.

## Comparing an assembly with a photograph

Give [register](diagnostics/registration.omg) at least four well-spaced
3D datums and their observed pixel centres, indexed from zero at the upper left.
Keep the features being evaluated out of the fit. Use a consistent length unit
for the datums, origin and distance range. Start with a plausible vector from
the object toward the camera. The solver searches locally for the viewing
direction and distance and solves for roll, focal length and lateral shift at
each step. The pinhole camera assumes square pixels and a centred principal
point. It does not correct lens distortion.

Check `valid`, the worst landmark, RMS and whether distance reached either
bound. Coplanar observations or a long lens can leave depth ambiguous even at
low RMS. Pass the fitted basis to `mesh_render.render_from_camera` for a
frame or `registration.project` to inspect held-out points. Apply the same
rigid pose and unit conversion to the camera as the model. Keep focal length
in pixels. See the [known-camera and rejection tests](tests/registration_test.omg).

To assess a part in several poses, fit the camera once using stationary landmarks.
Keep all points on that part out of the anchors. For each pose call
`registration.holdout(@fit, @targets[..], @mutable offsets[..])` with the same
original fit. The returned fit keeps the camera and distance and reports RMS,
worst error and index for just those targets. Each offset is predicted minus
observed in pixels, positive to the right and down. Pass world positions after
any assembly placement. Check validity before reading the output prefix.
An invalid anchor fit, no targets, insufficient space, points behind the eye
or nonfinite errors invalidate the whole comparison.

For a second item resting on the same horizontal surface use `registration.on_ground`. Provide that item's already supported 3D landmark positions and at least three pixel observations. Reuse the first item's fixed camera and length unit. Each ray intersects the plane at its landmark's known Y. The solver finds the rigid planar placement with least squared horizontal error. It reports the pixel residuals separately. Both groups must share a calibrated scale for dimensional conclusions. Inspect residuals and held-out silhouettes even when a fit is valid. An unknown lens, uncertain contact heights and edited photographs can all affect the result.

If a flat target leaves perspective ambiguous, compare the independent fit with `registration.shared_depth`. Supply a fixed set of observations and a second set in its own supported frame. The search locks each distance, refits the fixed target's camera, and uses the mean squared reprojection error across both sets to rank distances. The second object can only translate horizontally and yaw. A low combined error may still sacrifice one fit. Report both errors, compare held-out points and check the distance bounds. Use measured intrinsics for calibrated metrology.

To find an observation that dominates a registration, call
[`registration.omit`](diagnostics/registration.omg) for each index.
Number the fixed landmarks first and the mobile landmarks second.
Pass an empty second slice for a single object. Supply scratch space for
the larger group and leave at least four fixed and, when present, three
mobile observations after omission. Each trial refits the camera from
the remaining points. With a supported object the solver also refits its
planar placement. `rms_px` covers the retained observations. Only the
omitted point contributes to the signed `error`, after any placement.
Check `valid` before reading either result. Compare the selected depth,
remaining errors and the omitted point's error. A large change calls
for checking the physical datum, pose and observed pixel. Keep the
original observations in the report. See [single and paired tests](tests/registration_test.omg).

For a complete assembly view, call [turntable.frame](diagnostics/turntable.omg) with the resolved scene, upload vertices, an orthonormal camera frame and an inset in pixels from the image edges. The solve keeps the lens and orientation fixed. It moves the eye to the intersection of the tightest opposing perspective limits across all vertices, including hidden parts and leads. Check `valid` and the nearest depth in scene units. Add a backdrop only after framing. Keep the calibrated eye when comparing against a measured photograph.

Use `turntable.part_bounds` after resolving joints to measure the occupied intervals of a part, including its hidden vertices. Check `bounds_valid` before comparing support heights. Overlapping boxes alone cannot prove contact.

Use `registration.place` on individual points. Use `turntable.align_group` on one independent vertex range after resolving all joints. Convert the translation to scene units first. The operation rejects shared part IDs across the boundary and changes the selected part matrices together. Resolve kinematics again to restore the original placement. A visual comparison does not validate fit between the two items or route a cable between them.

### Measure a visible edge

After registering a camera, test a feature that did not set its pose. [edge_probe.scan](diagnostics/edge_probe.omg) reads a tightly packed RGBA8 buffer. Supply a row or column, inclusive search bounds, channel 0–3, threshold byte and crossing direction. Pixel centres start at zero. A value exactly at the threshold belongs to the high side.

Check `valid` and `count` separately. Bad bounds or insufficient storage give an invalid scan. A valid scan may have no crossing. With more than one, inspect `first_px`, `last_px` and the image. A highlight, shadow or foreground object can supply an extra edge. Use the same selection rule on every trial. Subtract two positions along the same axis to obtain a span in pixels. Repeat across nearby lines and thresholds before interpreting small changes. A fractional pixel from linear interpolation is an image observation. Converting it to a length requires separate camera and depth evidence.

[Regression tests](tests/edge_probe_test.omg) cover rising, falling and repeated edges, flat threshold samples, row and column strides, clipped windows and incomplete buffers. Run `omega build --offline --compare-tests --group EdgeProbeTests::run source/rendering/build.omg`.

## Inspecting an underside

Turn the part and camera together with [turntable.invert](diagnostics/turntable.omg) before a CPU render. This half turn about X keeps camera coordinates unchanged while the studio lights illuminate the underside. Resolve all part matrices first. Call it again with the returned camera after the capture to restore the original scene. This inspection pass assumes no cutaway or clipping against world bounds. [The registration tests](tests/registration_test.omg) cover translation, orientation and the return trip.

## Render a checked route

Choose the radial tessellation with [tube_sweep.sides_for](parts/tube_sweep.omg). Supply the jacket radius and allowable chord deviation in the same units and a maximum turn in degrees. The least multiple of four satisfying both limits preserves the cardinal sections. Zero means invalid inputs or more than 512 sides. This controls the round section only. Check curvature along the route separately.

[tube_sweep.emit_frames](parts/tube_sweep.omg) accepts the exact section frames returned by [the cable route screen](../geometry/mechanics/README.md#check-a-routed-cable). Supply a positive radius in millimetres and at least two right-handed frames. The mesh uses centimetres. Ring phase follows each frame’s X direction. The tube includes both end faces and writes to the opaque index stream. For n rings and m sides, reserve n × m vertices and 6 × (n × m − 2) indices. Check the return value and scene overflow. Run the [rendering checks](tests/shading_depth_test.omg) with `omega build --offline --compare-tests --group ShadingDepthTests::run --psi-work-budget 400000000 source/rendering/build.omg`.

## Refresh moving geometry

Use [cad_emit.place_loft](mesh/cad_emit.omg) to transform positions and normals from a centimetre loft into a rigid millimetre frame. For motion with fixed indices, keep the same vertex order, material and part assignment at every pose. [Paired strips](../geometry/README.md#move-a-paired-strip) provide that property for a formed section. Leave room in the scene bounds for its full motion.

Immediately after [vertex_reuse.since](mesh/vertex_reuse.omg) or compact, call `mapped_start` with the original run, old vertex count and new vertex count. Reject the invalid sentinel, which equals the new count. It detects a split run or a welded entry in the run. Keep the material and placement exclusive to the moving group so other geometry cannot point back into its range. Later compactions must preserve the prefix containing the run.

The [browser bridge](../distribution/desktop/README.md#publish-a-moving-vertex-range) and [Metal mesh pass](gpu/mesh_pass.omg) support a fixed range of changing vertices. For Metal call `update_vertices` before `render_shadow_pass`. It orders a depth clear behind the preceding presentation on the same queue and waits for completion before writing the shared buffer. Skip it when the revision matches. Replace the entire packet on any change to topology or draw buckets.
