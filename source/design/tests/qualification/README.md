# Qualification tests

[Design](../../README.md) · [Registration](../../build.omg)

| Group | Examples |
| --- | --- |
| [CoverTests](cover_test.omg) | Closed and exposed patches, absent targets, rear walls and unusable views |
| [EvidenceTests](evidence_test.omg) | Missing evidence, duplicates and unsupported release |
| [MechanicalMatesTests](mechanical_mates_test.omg) | Tipped axes, contact permissions, intermediate collisions and bore clipping |
| [RockingTests](rocking_test.omg) | Coupled plunge, tilt and unresolved contact |
| [LocatorTests](locator_test.omg) | Threaded pin wall, two-pin registration, pitch error and remote rotation |
| [DatumTests](datum_test.omg) | Multi-axis registration, missing measurements, residuals and degenerate anchors |
| [OpeningRowTests](opening_row_test.omg) | Position and web bounds, missed openings, sampling gaps and output exhaustion |
| [OpticsTests](optics_test.omg) | Prism entry, turn and exit, wet reflector, ambiguous edge and misses |
| [ProcessTests](process_test.omg) | Walls, narrow relief on sound stock, pocketed backing, mixed and duplicate wall pairs, blocked pull, unverified material properties and overload |
| [ProfilePrismTests](profile_prism_test.omg) | Concave relief, side clearance, edge crossing, containment and height separation |
| [ProfileGateTests](profile_gate_test.omg) | Signed sections, profile coverage and comparison failures |
| [StepReachTests](step_reach_test.omg) | Continuous contrast on turning rails, lost transitions, unsupported sections and side reach |

From the Fabrica root run `omega build --offline --compare-tests --group EvidenceTests::run source/design/build.omg`. Substitute the group under review.
