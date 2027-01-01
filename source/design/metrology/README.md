# Metrology

[Design map](../README.md) · [Geometry reference](../../geometry/reference/README.md) · [Qualification reports](../qualification/README.md)

| Task | Implementation |
| --- | --- |
| Compare signed local sections and projected profiles | [profile_gate.omg](profile_gate.omg) |
| Test a cutout or recess | [opening_gate.omg](opening_gate.omg), [groove_gate.omg](groove_gate.omg), [geom2d.omg](geom2d.omg) |
| Audit different regions of a mesh | [stratified_probe.omg](stratified_probe.omg) |
| Verify exported geometry | [readback.omg](readback.omg) |
| Combine measured and unverified evidence | [verdict.omg](verdict.omg) |

## A local profile contract

Register the reference and candidate to the same physical datums before measurement. Choose fixed section planes, feature masks, pitch and limits before evaluating the candidate. Retain provenance and registration uncertainty. A historical reconstruction can reveal regressions but cannot replace a traceable measurement.

Call `profile_gate.evaluate` with paired stations, a feature's `Limits`, a starting code and an error buffer. Use strictly increasing stations. Each selected run requires at least three observations and sufficient sampling density. Declare the required count explicitly so that trimming off a missing end cannot silently satisfy the gate. Split off designed openings with mask bits. Leave unexpected missing data marked unobserved.

| Code offset | Measurement | Comparison |
| --- | --- | --- |
| 0 | Smallest signed displacement | At least the lower limit in mm |
| 1 | Largest signed displacement | At most the upper limit in mm |
| 2 | RMS displacement over equally weighted selected stations | At most the RMS limit in mm |
| 3 | Peak distance from reference vertices to part segments | At most the nearest-distance limit in mm |
| 4 | Peak distance in the other direction | Same limit |
| 5 | Peak absolute change in signed turn | At most the turn limit in degrees |

Turn is the difference between the two adjacent tangent angles. This discrete integrated curvature depends on pitch. Compare the same stations at each revision. A sharp break displaced one station can cause large differences on both sides even with small overall RMS. Inspect the local signed errors before fairing a feature.

A sampled violation yields a failure. An in-limit sample remains unknown with `sampled_pass` set. Invalid masks, bad dimensions, malformed spacing, insufficient capacity or missing observations remain unknown with that flag clear. Only use point errors when `stats.valid` is true. These comparisons cannot bound unsampled regions.

## Verification

Run from the Fabrica root with the project's Omega toolchain.

```sh
omega build --offline --build-dir build/profiles --compare-tests --group ProfileGateTests::run --psi-work-budget 50000000 source/design/build.omg
```

The [tests](../tests/qualification/profile_gate_test.omg) cover ray and silhouette sampling, a signed triangular witness in both directions, a removed corner, split masks and invalid input.
