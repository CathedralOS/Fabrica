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

## Local visibility for real-time views

The standard encoder writes FCAD v2. To account for the sky blocked by the part itself, use `slot_export_visible` with positive search radius (mm) and 8 to 128 cosine-weighted directions per corner. [Exposure](exposure.omg) queries an indexed copy of the paired solid. The solid stays immutable. Each triangle corner contributes its area-weighted estimate at barycentric weights 1/2, 1/4, 1/4. This quadrature preserves linear changes across the face when projected onto the corner basis. Sampling only the boundary can darken a broad engraved floor. Hits contribute a squared falloff up to the search radius. No occlusion is inferred from a part name, material, color or height.

FCAD v3 adds one byte per split vertex after the unchanged geometry payload. The direct [mesh emitter](../../../rendering/mesh/cad_emit.omg) packs it into the existing ambient visibility field on load. Adapters that pose the decoded vertices themselves can call `apply_visibility` on the exact original vertex span. Keep the same order. Compare against the v2 version and check the STL positions. [Tests](../tests/exposure_test.omg) cover sample distribution, mismatched spans and metadata.

This is a local, static lighting estimate. Other bodies, contact shadows, moving elements, transmission and indirect bounces are outside the calculation. Never use it as a clearance or line-of-sight test.

## Captive plungers

Use [plunger.measure](plunger.omg) on a paired housing with an open bore. Place the datum at the unpressed contact, normal toward the exterior. Size the probe just outside the bore for the local rim, and set the search ceiling beyond the proposed key face. A second probe covers the entire flange and its radial allowance. Their axial spans determine both stops and the rolled rim. Specify radii and travel in millimetres. The [fit tests](../tests/plunger_test.omg) cover missing stock, contact relief, binding and retention at the inradius of a polygonal flange.

Pass the same spec, contact and successful fit to `build`. Check the finished solid again after cutting markings. The radial bound covers the rigid axial stroke on that axis. Retention compares the inscribed flange to the nearest material. Check distributed seating, adjacent keys, side loads, rotation, tolerances and membrane response separately. A relief around the stem allows the switch to extend into the skirt during compression.

## Drafted markings

Use [engrave](engrave.omg) with a closed sketch at the nominal surface, a right-handed frame, depth, positive overrun and draft slope in millimetres per millimetre. Build the outer cutter with `outline`. For each preserved island use `counter` with a positive extension past both ends. Each hole must remove material and reduce the tool Euler characteristic by two. Require `cut` to remove a positive minimum volume while preserving the part Euler characteristic. Discard the scratch result on failure. Finish and inspect intersections, residual walls, dimensions, tool access and draft after cutting.

[Lettering](lettering.omg) provides centred solid tooling for a small set of uppercase symbols (A, B, C, L, R, S, T). The nominal height controls the pitch. Unknown glyphs fail. Other marks can supply their own outlines. [MarkingTests](../tests/marking_test.omg) check draft direction for the die and both counters, invalid tooling and missing contours.

## Reducing redundant cuts

Call `lean_mm` in place of `finish_mm` to reduce planar subdivisions after finishing. It allows 24 rounds. `lean_mm_with_budget` accepts a round limit, with zero running just the finishing stage. Each round selects [disjoint collapses](redundant.omg) on planar faces and straight edges. Retained points stay fixed. The full fan must preserve winding, satisfy the two common neighbours test and keep old and replacement planes within 2.5% of the specified tolerance at the opposing points. Each round checks vertex and face counts, pairing, degeneracy and Euler characteristic. The last check includes connectedness.

These are local bounds. Compare the two surfaces in both directions and repeat feature checks before publishing. [ReductionTests](../tests/reduction_test.omg) cover plane error, collapsed triangles and reversed winding.

## Bounds and failure modes

Allocate scratch storage once outside the runtime hot path. A slot holds up to 32,768 vertices and 65,536 triangles. The packed format has a 16-bit vertex index. The STEP buffer holds 32 MiB. Check counts, overflow state and return values. Publish a manifest only after all requested outputs succeed. A failed run may have written a subset.

Finishing merges very short connected edges with a bounded vertex displacement. It can flip a diagonal to improve a sliver. The displacement bound applies to merged vertices. It is not a surface-error guarantee. Recheck topology, orientation, degeneracy, connectedness and Euler characteristic. An internally paired surface can still intersect itself, lose a recess or collide with another part. Test nominal parts and entire motion envelopes independently.

No material behavior, molding process, machining setup or physical qualification is inferred from a file format. Validate threaded features, tool access, tolerances, wall thickness, draft, shrinkage and any reference alignment separately.
