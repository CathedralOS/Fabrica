# Outer-layer artwork

[Rendering](../README.md) · [CAM polarity](../../pcb/cam/plot/README.md) · [Regression cases](artwork_test.omg)

1. Allocate an RGBA8 atlas once. Give each board face a nonoverlapping [Tile](atlas.omg) in the same image. Record the shared stride and row count in pixels. The first and last sample centres represent the lower and upper limits of each board axis. Budget a minimum of two centres per axis.
2. Call [copper.faces](copper.omg) with the top and bottom tiles. Pass `labels = true` and a nominal ink colour to include the printed legend. For one side, use `face` or `labeled_face`. Supply the [material colours](finish.omg) in sRGB and the footprint IDs whose surface pads already have geometric thickness. Even when a raised pad owns its metal, the solder mask aperture remains. A zero-length list draws all pad lands. Treat a false return as unusable artwork for the requested faces.
3. Record the scene vertex count. Emit a textured [profile_board](../parts/profile_board.omg) substrate, then call [atlas.place](atlas.omg) once on that fresh range with its top normal and pair of tiles. Opposite normals select opposite layers. Keep the same board-local coordinates on both faces. Do this before vertex reuse or transforming parts for the view.
4. Upload on assembly or material changes. For an interactive display, optionally [index selected nets](#input-activity) after the bake. The CPU and GPU sample with linear filtering and edge clamping.

Each paired operation checks disjoint image ranges and validates the immutable board once for both layers. Validation covers [drill clearances](../../pcb/cam/drc.omg) on every call, including when a board was edited in place. The hit index describes the finished image. Rebuild it after any artwork change.

The [subpixel rasterizer](coverage.omg) uses two 16-bit masks in each output word for a 4 × 4 coverage grid. Copper pours, clearance tools and positive copper use the Gerber writer’s marks and relief rule. Covered and open samples use the actual solder-mask expansion, including owned barrels and membrane windows. Routing vias are tented. Resolve colours only after compositing. Overlapping strokes on the same net do not thicken each other. Material alpha follows the PCB shader convention.

[Contact banks](../../pcb/README.md#bare-contact-banks) reveal bare laminate between their lands and keep the masked part of a copper tail covered. The card window and the pads use separate shapes. Leave those footprint IDs out of any list of separately raised pads when baking the bank as copper.

A rectangular mark combines four column tests with four row tests. For a capsule, a conservative strip around the infinite line excludes distant pixels before the sixteen distance tests. A clear operation on an empty plane and a positive operation on a full plane leave the word unchanged. Keep sample positions and boundary ties consistent across both mask planes and the activity path. The [coverage tests](artwork_test.omg) compare the resulting words with independent sample counts and patterns.

The [finish pass](finish.omg) clears each tile row in bulk. It interprets each complete four-byte texel as a little-endian word, so the first byte in the final image is always red. Prepare the two uniform values once per row for fully masked laminate and covered copper. A partial copper mask, any opening or any legend sample still uses the full coverage calculation. `ArtworkTests` compares direct conversion with the two-pass legend path, including tile guards and metallic alpha.

The [legend pass](legend.omg) preserves masked, bare and exposed area counts in 15 bits. It reuses the other half of the pixel to accumulate positive strokes and clear images at the same 16 positions. Coverage of the resulting legend modulates the averaged material. Both paths use the [CAM artwork](../../pcb/cam/plot/README.md#legend-registration). Inspect clipped text and marks on the actual Gerbers.

This is a visual approximation. Edges are accurate only to the sample grid. The mesh owns drilling, cutouts and component geometry. Use CAM verification for electrical isolation, edge clearance and minimum feature size. Reject unsupported split-plane cuts. Neither the colours nor the metal response certify a particular vendor’s stackup.

Run `omega build --offline --compare-tests --group ArtworkTests::run --psi-work-budget 350000000 source/rendering/build.omg` from the repository root.

## Input activity

[activity.index_pair](activity.omg) indexes pads, via lands and traces in top-then-bottom order on the finished RGBA8 atlas. Supply caller-owned `Hit` storage, the same two tiles as the bake and a [signal mask](../../pcb/core/signal_mask.omg) of local net IDs 1 through 63. To index just one tile, pass an empty `Index` to `activity.append`. Use separate indexes on disjoint tiles for different boards. A repeated net number on two boards has no implied connection. Verify `!failed` and check the `found` bits against the nets expected to have visible artwork. Each hit stores one mark's 4 × 4 sample mask at one texel. Allow room for repeated strokes. Rebuild after a layout or material change.

On a mask change call `activity.show` with that board's records, the same atlas, the active bits and an RGB accent. Publish a new texture generation only after a successful update. Zero restores the original RGB bytes. The four passes borrow two colour bytes during the call, combine subpixel coverage by union, then restore or tint the colour. Nothing reads or changes the metallic channel. An invalid index or short buffer fails before any pixel writes. Hold the atlas exclusively while updating it.

The caller supplies the meaning of the events. A lit route identifies the copper associated with an event. It cannot establish connectivity, direction, voltage or current. The overlay omits pours, inner layers and unrouted connections. Raised components can occlude a textured land. Use the ordinary material bake for physical views and leave inspection colours out of fabrication exports.

## Send an incremental atlas update

Use [patch.omg](patch.omg) when the only atlas change was a new event mask. Retain each board’s previous mask XOR its current mask. On demand, call `reset` once on 1–64 caller-owned `Band` records and `append` once per changed board with its index and XOR mask. Each band bounds the changed hits in a disjoint horizontal strip. More bands narrow uploads but increase calls. Then `pack` the rectangles from the final RGBA8 atlas to include overlapping nets and every colour channel. Check every return. Publish the complete image if any append failed or pack returned zero.

The [browser transport](../../distribution/desktop/web/scene3d_mesh_gpu.js) can request this packet for adjacent generations with `mesh_pcb_patch(state, previous)`. Return its byte address or zero. The first little-endian u32 is the total length, including itself. Each record contains four little-endian u32 values for x, y, width and height followed by tightly packed RGBA8 rows. Coordinates start at the upper left. Keep records in ascending, disjoint row ranges. First use, resize, skipped generations and invalid packets use the complete atlas. The [regression](artwork_test.omg) exercises exact fit, row stride, overlap rejection and short storage.
