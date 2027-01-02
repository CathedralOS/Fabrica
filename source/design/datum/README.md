# Register measured axes

[Design map](../README.md) · [Surface measurements](../metrology/README.md) · [Examples and failures](../tests/qualification/datum_test.omg)

| Task | Entry point |
| --- | --- |
| Identify closed section contours in unordered segments | [contours.measure](contours.omg) |
| Find the common direction of parallel holes, bosses or guides | [axis.fit](axis.omg) |
| Place a right-handed frame on two of those axes and an independent plane | [pair.register](pair.omg) |
| Read coordinates in that frame | [pair.coordinates](pair.omg) · [frame_point](../../geometry/solid_kernel/core/types.omg) for the reverse transform |

## Section contours

Supply up to 8192 unordered [slice segments](../../geometry/reference/ref_extract.omg), one `Link` of scratch per segment and space for each `Loop`. For each endpoint require exactly one reciprocal partner on another segment. The absolute tolerance applies separately in each coordinate and must be in [0, 1] mm. Keep it small relative to the minimum distance between distinct vertices. The bounded search takes quadratic time per section and belongs in offline metrology.

Require `valid` before using any output. Invalid coordinates outside ±1,000,000 mm, inadequate storage or an invalid tolerance reject the survey. Count only cycles with at least three edges. Each result gives both coordinate extents. Check `unused_edges` for open or ambiguous chains. Discard a section with unused edges when evaluating a closed solid. When measuring an incomplete archive, record these omissions separately. A cycle alone does not exclude self-crossings, establish circularity or identify a bore.

## Section centres

Supply one `Center` per measured section in a common orthonormal frame. Use millimetres. Identify a track by its zero-based `feature` index. Supply a known section `station` and two measured transverse coordinates `u` and `v`. The order of tracks may interleave. Each track needs at least three strictly increasing stations spanning at least `min_span_mm`. The output slice length sets the required number of tracks. Reuse the storage between trials.

Accept the result only if `valid`. A missing track, invalid index, repeated station, span below the supplied minimum or coordinate outside ±1,000,000 mm invalidates the entire fit. The minimum span must lie in [0.000001, 2000000] mm. Supply at most 1,048,576 centres. Discard partial output after any failure.

The fit minimises squared transverse distance with one common slope and a separate intercept for each track. It accumulates centred cross products within tracks. Moving a short bore far from another bore cannot lengthen its measurement baseline. Each output axis passes through its own mean point. The direction has components `(du, dv, 1)` in the order `(u, v, station)`. Permute these components and the mean points into physical XYZ before registration.

The common slope weights every sample equally. A longer track contributes more leverage. `lever_mm` is the square root of the sum of squared station offsets about each track's own mean. Inspect the RMS over all centres, the peak for each feature and the input at `worst`. Check the direction on a separate set of features. Small residuals alone cannot establish parallelism, uncertainty, circle quality or the direction of force.

## Two anchors and a plane

Pass two measured axis points in source XYZ, the corresponding two planar locations in target XY and a nonzero direction pointing toward target +Z. Its normalised value is **n**. Choose `offset_mm` from an independent seat or gauge. The equation of the target zero plane in source coordinates is **n** · **p** = `offset_mm`. A change of plane height must leave the planar measurement unchanged.

Registration matches the projected midpoint and direction. Each anchor retains half of any pitch discrepancy as `residual_mm`. Both projected and specified pitch must be at least 0.000001 mm. Components of inputs and the resulting origin must lie within ±1,000,000 and the direction length must exceed 0.000001. Require `valid` before using the frame. The resulting frame is rigid. A known pitch is a cross-check and never a scale factor.

In coordinates with Y up, one convenient choice of target axes is (+X, −Z, +Y). Supply anchors as (X, −Z). Test held-out bore locations, parting planes, moving hardware, wall stock and assembly clearance independently before using a registration in production.
