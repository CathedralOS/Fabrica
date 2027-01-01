# Outer-layer artwork

[Rendering](../README.md) · [CAM polarity](../../pcb/cam/plot/README.md) · [Regression cases](artwork_test.omg)

1. Allocate an RGBA8 atlas once. Give each board face a nonoverlapping [Tile](atlas.omg) in the same image. Record the shared stride and row count in pixels. The first and last sample centres represent the lower and upper limits of each board axis. Budget a minimum of two centres per axis.
2. Call [copper.face](copper.omg) for each outer layer. Use `labeled_face` with a nominal ink colour to include the printed legend. Supply the [material colours](finish.omg) in sRGB and the footprint IDs whose surface pads already have geometric thickness. Even when a raised pad owns its metal, the solder mask aperture remains. A zero-length list draws all pad lands. Treat a false return as an unusable tile.
3. Record the scene vertex count. Emit a textured [profile_board](../parts/profile_board.omg) substrate, then call [atlas.place](atlas.omg) once on that fresh range with its top normal and pair of tiles. Opposite normals select opposite layers. Keep the same board-local coordinates on both faces. Do this before vertex reuse or transforming parts for the view.
4. Upload on assembly or material changes. Signal changes do not affect physical colours. The CPU and GPU sample with linear filtering and edge clamping.

The [subpixel rasterizer](coverage.omg) uses two 16-bit masks in each output word for a 4 × 4 coverage grid. Copper pours, clearance tools and positive copper use the Gerber writer’s marks and relief rule. Covered and open samples use the actual solder-mask expansion, including owned barrels and membrane windows. Routing vias are tented. Resolve colours only after compositing. Overlapping strokes on the same net do not thicken each other. Material alpha follows the PCB shader convention.

[Contact banks](../../pcb/README.md#bare-contact-banks) reveal bare laminate between their lands and keep the masked part of a copper tail covered. The card window and the pads use separate shapes. Leave those footprint IDs out of any list of separately raised pads when baking the bank as copper.

The [legend pass](legend.omg) preserves masked, bare and exposed area counts in 15 bits. It reuses the other half of the pixel to accumulate positive strokes and clear images at the same 16 positions. Coverage of the resulting legend modulates the averaged material. Both paths use the [CAM artwork](../../pcb/cam/plot/README.md#legend-registration). Inspect clipped text and marks on the actual Gerbers.

This is a visual approximation. Edges are accurate only to the sample grid. The mesh owns drilling, cutouts and component geometry. Use CAM verification for electrical isolation, edge clearance and minimum feature size. Reject unsupported split-plane cuts. Neither the colours nor the metal response certify a particular vendor’s stackup.

Run `omega build --offline --compare-tests --group ArtworkTests::run --psi-work-budget 350000000 source/rendering/build.omg` from the repository root.
