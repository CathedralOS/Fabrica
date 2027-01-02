# Studio tools

| Task | Entry |
| --- | --- |
| Inspect a resolved opaque assembly under soft lighting | [scene_trace.prepare](scene_trace.omg) and [study.render](study.omg) |
| Find exposed components sharing a selection ID with their enclosure | [exposure.survey](exposure.omg) |
| Inspect fine seams at four or sixteen samples per pixel | [sampling.four, sampling.resolve and sampling.resolve_sixteen](sampling.omg) |
| Emit vector strokes in a part frame | [decal_mesh](decal_mesh.omg) and [decal_font](decal_font.omg) |
| Add a CRT to the bench | [studio_crt](studio_crt.omg) |
| Inspect selected assemblies in one mesh pool | [isolation.exchange](isolation.omg) and [round-trip tests](isolation_test.omg) |

## Check exposure by emitted range

Record the opaque index count before and after emitting a target. Pass
that half-open [OpaqueRange](../mesh/mesh_partition.omg) with the
prepared scene, camera and far distance in centimetres to
[exposure.survey](exposure.omg). Use the original index order, before
GPU partitioning. Rebase ranges after any change to that order.

The offline tracer preserves each triangle's source offset during
filtering. X-ray stream geometry can occlude the target. The nearest
two-sided hit at each pixel centre counts even if the target and cover
share a material and a part ID. `first_source` is the original index
offset. `first_face` indexes the prepared scene. Only use these witnesses
when `valid` is true and `exposed` is positive.

Keep the entire target in frame, more than 0.001 cm in front of the
camera and closer than the far distance. Use an orthonormal pinhole
camera with focal length 64–1,000,000 pixels. The [coverage tests](../tests/coverage_test.omg)
check invalid ranges, filtering, the eye plane and a subpixel target.
A valid survey requires a pixel-centre ray that intersects the isolated
target even if another triangle blocks that ray in the assembly.

The projected extreme vertices bound each projected segment when
both depths are positive. The guard adds one pixel on every side. Only
centres outside this padded box count toward `excluded`. Check that
`rays + excluded` equals the image area. `covered` counts scene hits on
traced rays. A clear view samples one camera and one pose.

## Isolate an assembly

Capture [vertex_reuse.prefix](../mesh/vertex_reuse.omg) at assembly boundaries after completing each compaction. Each `Span` contains a pair of these prefixes. Its triangles must be complete in all three index streams and reference only vertices in that span. Supply disjoint spans in draw order and the saved full prefix to `exchange`. Pass `restore = false` on entry. The live counts then cover only the selected assemblies. Repartition indices and upload the current counts after a successful transition.

Keep the same backing arrays and preserve all displaced entries beyond the live counts. A shorter packet saves drawing work and upload bandwidth. It does not make the displaced storage disposable. Save and restore any range borrowed by temporary geometry before reversing the exchange. Use the same spans and full prefix with `restore = true` on exit. The operation keeps joints, framing bounds and part IDs, invalidates prepartitioning, and rejects bad inputs before moving data. Rebase any application-owned index ranges separately.

## Compare a physical assembly with a live preview

Allocate `scene_trace.Work` in a separate offline arena. Resolve all part transforms, turn the assembly as needed and call `prepare` with both index streams. Rebuild after each pose or geometry change. Keep the scene and vertex buffers fixed between preparation and rendering. The combined visible mesh holds up to 327680 triangles (`scene_trace.LIMIT`). Check `fits_unfiltered(opaque_icount, xray_icount)` to budget for both streams before hiding parts. `prepare` checks each stream for complete triangles and available storage, skips filtered triangles and fails on the first visible triangle over the limit. X-ray, overflow and cutaway states fail preparation. Hidden and translucent parts are omitted.

Supply 1–128 samples per directional source and 1–128 cosine-weighted sky samples. `radius_tangent` is the tangent of the light's angular radius, from 0 inclusive to 1 exclusive. `ambient_radius_cm` limits local sky occlusion. All three direct lights use the same directions and [surface response](../mesh/mesh_light.omg) as the rasterizer. Shadow rays replace baked visibility for this pass.

The offline pass rotates each light and sky sampling pattern through 32 phases, selected deterministically by the pixel coordinate. The radial offset visits every stratum of an annulus once per cycle. This distributes the error at broad penumbras that otherwise show a row of discrete lamp shadows. A four-sample pixel uses four different phases. All occlusion comes from intersections in the prepared scene. The extra 372 KiB of direction tables live only in `scene_trace.Work`. Direct callers of `transmission` supply `sampling.phase(x,y)` in the full-resolution image.

Pass the original camera and texture to `study.render`. Check its result before reading RGBA, owner and depth. Each pixel tests one ray through its centre against actual faces. Owner 255 means background. Hit depth is distance along the ray in centimetres. Do not unproject it as raster depth. The study omits screen content, transparency and decal depth bias. Review fine edges up close because an individual ray can miss a subpixel seam.

This pass can reveal obscured holes, floating markings and bad transitions. Use section measurements and mechanical tests for clearances and wall thickness.


For an opaque raster or study, `sampling.four` doubles the dimensions and focal length together. Allocate colour, owner and depth for the larger frame. Count exposed samples and inspect ownership at full resolution before calling `sampling.resolve`. It averages four linear light values per output pixel and writes display RGB into the front quarter of the same buffer. Discard the buffer on failure, including any nonopaque input. The original camera describes the resolved colour frame only.

For a 4 × 4 grid, call `sampling.four` twice on the camera and allocate for sixteen times the original pixel count. Pass the fourfold camera and the finished opaque frame to `sampling.resolve_sixteen`. It averages all sixteen linear values before rounding once, then writes the original frame size into the front sixteenth of the buffer. Two successive 2 × 2 resolves introduce an extra display conversion and can shift an output channel by a code value. Both APIs use a 256-entry decode table local to the call.
