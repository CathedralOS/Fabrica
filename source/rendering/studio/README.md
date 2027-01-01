# Studio tools

| Task | Entry |
| --- | --- |
| Inspect a resolved opaque assembly under soft lighting | [scene_trace.prepare](scene_trace.omg) and [study.render](study.omg) |
| Emit vector strokes in a part frame | [decal_mesh](decal_mesh.omg) and [decal_font](decal_font.omg) |
| Add a CRT to the bench | [studio_crt](studio_crt.omg) |

## Compare a physical assembly with a live preview

Allocate `scene_trace.Work` in a separate offline arena. Resolve all part transforms, turn the assembly as needed and call `prepare` with both index streams. Rebuild after each pose or geometry change. Keep the scene and vertex buffers fixed between preparation and rendering. Limit the combined visible mesh to 262144 triangles. X-ray, overflow and cutaway states fail preparation. Hidden and translucent parts are omitted.

Supply 1–128 samples per directional source and 1–128 cosine-weighted sky samples. `radius_tangent` is the tangent of the light's angular radius, from 0 inclusive to 1 exclusive. `ambient_radius_cm` limits local sky occlusion. All three direct lights use the same directions and [surface response](../mesh/mesh_light.omg) as the rasterizer. Shadow rays replace baked visibility for this pass.

Pass the original camera and texture to `study.render`. Check its result before reading RGBA, owner and depth. Each pixel tests one ray through its centre against actual faces. Owner 255 means background. Hit depth is distance along the ray in centimetres. Do not unproject it as raster depth. The study omits screen content, transparency and decal depth bias. Review fine edges up close because an individual ray can miss a subpixel seam.

This pass can reveal obscured holes, floating markings and bad transitions. Use section measurements and mechanical tests for clearances and wall thickness.
