# Reference geometry

[Geometry map](../README.md) · [Local profile gates](../../design/metrology/README.md) · [Tests](../../design/tests/qualification/profile_gate_test.omg)

| Task | Entry | Scope |
| --- | --- | --- |
| Inspect STL or KiCad input | [ref_extract.omg](ref_extract.omg) | Bounds, slices, contours and PCB edge extraction |
| Compare two STL files | [ref_diff.omg](ref_diff.omg) | Area sampling, surface distance and raster silhouettes |
| Follow STL comparison internals | [mesh_source.omg](mesh_source.omg), [sampling.omg](sampling.omg), [distance.omg](distance.omg), [silhouette.omg](silhouette.omg), [numeric.omg](numeric.omg) | Import, sample, search, project and format numerical data |
| Probe finished kernel triangles | [section_profile.omg](section_profile.omg) | Orthographic extremum or intersection at one fixed station |
| Compare local curves | [profile_diff.omg](profile_diff.omg) | Signed point-to-segment distances in both directions, displacement, RMS and change in turning angle |

## Local coordinates

Give `outermost` an orthonormal right-handed frame in millimetres. Its station follows `x_dir`, the transverse dimension follows `y_dir` and the measured height increases along `normal`. In silhouette mode the algorithm checks all edges crossing the station and takes the greatest height over the full transverse span. In section mode the transverse coordinate is zero. It intersects that ray with the triangles. Recover a surface point with `frame_point(frame, u, hit.transverse, hit.height)`.

Use a closed verified solid and its live vertex and triangle counts. The sampler consumes consecutive half-edge triples. Invalid indices, nonfinite vertices, zero-area triangles and invalid frames invalidate the query. A valid query can miss. Preserve that distinction when recording a bore, gap or absent surface. An outermost intersection cannot establish thickness or identify an undercut. Probe from other directions or use a closed section loop when needed.

## Signed error

A station contains a coordinate, the reference and candidate heights there, feature bits and an observation flag. Select one feature bit per call. An inactive station separates runs, including in the nearest-segment search. A missing active observation invalidates the comparison. Scratch must cover every input station. Ignore it when `valid` is false.

Positive displacement means the candidate extends farther outward. Both directed distances use that sign. Their magnitudes are shortest distances from a sampled vertex on one curve to the other curve's segments within the same run. A triangular bump sampled against a straight line can produce a larger part-to-reference distance than the reverse. The reported peaks use absolute magnitudes.

The implementation uses caller-owned memory, at most 1,024 stations, one triangle scan per query and a quadratic search within each selected run. This is suitable for offline local checks. For large meshes use the existing whole-surface comparison for initial screening.
