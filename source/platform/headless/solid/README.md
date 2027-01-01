# Headless solid export

A product compiler owns its dimensions, mating frames, operations and physical probes. This package owns reusable memory, topology checks and encoders. Callers can use it without initializing a window, renderer or emulator.

| Step | Entry | Invariant |
| --- | --- | --- |
| Author | [solid_arena.omg](solid_arena.omg) | Construct a `SolidSlot` in millimetres. Keep inputs, scratch and result slots distinct. Check each Boolean and the intended geometric change. |
| Prepare | [finish.omg](finish.omg) | Run `finish_mm` once on each completed part with an explicit tolerance. The N64 uses 0.001 mm. Check the report before any export. |
| Check | [kernel](../../../geometry/solid_kernel/README.md) | Inspect the finished geometry at all datums. Require expected feature count, wall sections, positive volume and fit. |
| Pack | [packed_solid.omg](../../../geometry/solid_kernel/export/packed_solid.omg) | `slot_export_fcad_and_stl` compares every packed triangle corner with the STL position. Split normals can duplicate render vertices. |
| Exchange | [faceted_step.omg](faceted_step.omg) | `encode` exposes the byte buffer for verification. `export_faceted_step` writes the same paired solid as planar STEP faces. A STEP reader can import it as a solid. The feature history remains in source. |
| Consume | [FCAD](../../../geometry/cad_ingest/cad_asset.omg), [STL](../../../manufacturing/mesh/stl.omg), [3MF](../../../manufacturing/three_mf/plate_3mf.omg) | V2 stores float32 millimetres. V1 remains readable. Weld identical positions separately for each 3MF object to preserve contact between distinct solids. |

## Captive plungers

Use [plunger.measure](plunger.omg) on a paired housing with an open bore. Place the datum at the unpressed contact, normal toward the exterior. Size the probe just outside the bore for the local rim, and set the search ceiling beyond the proposed key face. A second probe covers the entire flange and its radial allowance. Their axial spans determine both stops and the rolled rim. Specify radii and travel in millimetres. The [fit tests](../tests/plunger_test.omg) cover missing stock, contact relief, binding and retention at the inradius of a polygonal flange.

Pass the same spec, contact and successful fit to `build`. Check the finished solid again after cutting markings. The radial bound covers the rigid axial stroke on that axis. Retention compares the inscribed flange to the nearest material. Check distributed seating, adjacent keys, side loads, rotation, tolerances and membrane response separately. A relief around the stem allows the switch to extend into the skirt during compression.

## Bounds and failure modes

Allocate scratch storage once outside the runtime hot path. A slot holds up to 32,768 vertices and 65,536 triangles. The packed format has a 16-bit vertex index. The STEP buffer holds 32 MiB. Check counts, overflow state and return values. Publish a manifest only after all requested outputs succeed. A failed run may have written a subset.

Finishing merges very short connected edges with a bounded vertex displacement. It can flip a diagonal to improve a sliver. The displacement bound applies to merged vertices. It is not a surface-error guarantee. Recheck topology, orientation, degeneracy, connectedness and Euler characteristic. An internally paired surface can still intersect itself, lose a recess or collide with another part. Test nominal parts and entire motion envelopes independently.

No material behavior, molding process, machining setup or physical qualification is inferred from a file format. Validate threaded features, tool access, tolerances, wall thickness, draft, shrinkage and any reference alignment separately.
