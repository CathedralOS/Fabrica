# Design & Verification (`source/design/`)

Use the [package](build.omg) for reusable checks and the tables below to find their inputs and tests.

| Door | Purpose | Modules |
| --- | --- | --- |
| [Assembly](assembly/README.md) | Multi-part assembly graphs, constraints, sockets, and OEM reference envelopes | `assembly.omg`, `constraints.omg`, `socket.omg`, `reference_spec.omg`, [board seating](assembly/seating.omg) |
| [`audit/`](audit/) | Hardware release audit gates & post-mesh bore/interference verification | `device_audit.omg`, `fit_verify.omg` |
| [`lint/`](lint/) | Visual smoothness, close/far-zoom z-fight, light-leak, and realism linters | `visual_lint.omg`, `scene_lint.omg`, `scene_interference.omg`, [crease review](lint/crease_review.omg), `zfight_lint.omg`, [overlap summary](lint/zfight_summary.omg), `light_leak_lint.omg`, `realism_lint.omg` |
| [Metrology](metrology/README.md) | Independent probes and export readback | [step reach](metrology/step_reach.omg), [verdict](metrology/verdict.omg), [opening](metrology/opening_gate.omg), [surface](metrology/stratified_probe.omg) |
| [Process](process/README.md) | Material intervals, wall sections, draft, pull obstruction and fastener limits | [Profiles](process/profile.omg), [surface](process/surface.omg) |
| [Qualification](qualification/README.md) | Bounded evidence records, signed samples and conservative verdicts | [evidence](qualification/evidence.omg) |
| [`tests/`](tests/) | Unit & integration tests registered in `build.omg` | `design_test.omg`, `device_audit_test.omg`, `scene_lint_test.omg`, `light_leak_lint_test.omg`, `realism_lint_test.omg` |

## Read an assembled scene audit

Run the [scene tests](tests/scene_lint_test.omg) with `omega build --offline --compare-tests --group SceneLintTests::run source/design/build.omg` from the repository root.

[Gate 13](lint/zfight_lint.omg) retains the raw triangle pair count and up to 16 witnesses. Require `passed`. Insufficient entry storage or an exhausted search budget now blocks a pass even when no candidates were found. For an exhaustive offline traversal, bound `max_checks_per_cell` by the grid entry capacity and check `storage_overflow` and `truncated_queries` on both runs.

Triangles spanning more than 64 padded grid cells bypass the hash. The linter transforms up to 64 such triangles at a time and reuses them for every query. Regular pairs are tested during the first pass. A mixed pair belongs to its regular triangle and an oversized pair belongs to its lower triangle index. The [batch test](tests/scene_lint_test.omg) checks the same 12 overlaps with all oversized, all regular and mixed input. Compare complete totals between implementations. The traversal order determines which witnesses and part rows fill the bounded lists.

The `depth_separated` count is a subset of `near`. It uses a separating face plane and all three vertices on the opposite face. Given two hits along a ray, their Euclidean separation bounds the distance along that ray. Multiply the bound by the least allowed cosine to the optical axis for a conservative view-depth interval. The largest inverse-projection derivative at the stated maximum Z converts depth24 increments to millimetres. By default the test assumes Z ≤ 100 cm, a 60° half-cone, clip planes at 0.25 and 500 cm, and two depth increments. A 0.20 mm sheet clears that threshold but fails it at Z = 200 cm. These observations describe ideal perspective depth quantization only. They do not establish visibility, account for shader error or change the raw failure count. Keep decal bias and coplanar faces separate.

The [summary](lint/zfight_summary.omg) separates depth-biased pairs, same-facing and opposed coplanar pairs, and remaining near pairs. Coplanarity requires all six distances to the opposite plane within 0.001 mm and absolute normal dot product at least 0.999999. Duplicate triangles are a subset of same-facing pairs. Totals include every candidate. Pair rows cover the first 32 part combinations and `unlisted` counts further hits. Opposed faces may be intended contacts, intersections, or reversed triangles. Review the physical interfaces separately. No class receives a release exemption.

[Gate 14](lint/scene_lint.omg) and the [closed-state check](lint/scene_interference.omg) require both parts of each enabled rule to be present. For a closed assembly include the solid shells even if they occupy a separate X-ray draw stream. Compare `clearance_rules_checked` and `rules_checked` with the numbers requested. An unevaluated rule fails the gate without adding a physical violation. An incomplete edge table fails smoothness.

Gate 14 retains its strict verdict. An optional [corner review](lint/crease_review.omg) compares the populated edge table and raw report with independently declared design edges in world millimetres. Provide one scratch byte per declaration. A resolved review requires a unique correspondence by part ID, both endpoints within 0.002 mm and turn within 0.05°. Extra, missing, shifted or ambiguous edges fail that review. These bounds cover quantization and placement of rendered vertices. They cannot establish manufacturing tolerances. Keep the raw results and retain the pinch, clearance, overflow and interference checks.

[Gate 15](lint/light_leak_lint.omg) scans each distinct protected part separately against the entire assembled scene. The default uses 1,144 rays per target and shares one spatial grid. A distant second board can cause the old combined bounding box to aim between the two. Check `passed`, `parts_targeted`, `parts_missing` and `pcb_hits`. Empty requests, IDs outside 0–127, invalid stream lengths and missing protected geometry fail. A missing target contributes no fabricated hit. The first 16 unexempted hits retain their world-space ray in millimetres, range, part ID and per-target ray index in `witnesses`. Iterate to `witness_count`. Replay with `first_surface_mm` or aim a close camera along the ray. The total hit count continues beyond this sample. Zero hits means none of the sampled directions exposed a protected part. The [visibility tests](tests/light_leak_lint_test.omg) run with `omega build --offline --compare-tests --group LightLeakTests::run source/design/build.omg`.

For a particular joint or aperture, use `first_surface_mm` from [the same linter](lint/light_leak_lint.omg) with [Ray3 and SceneSpec](lint/light_leak_geom.omg). Supply triangle counts in `n_op`, `n_xr` and `total` and millimetres per scene unit in `scale`. The protected mask can be empty. `valid_scene_buffers` checks counts, capacities and scale. Each query normalizes the direction and scans all eligible triangles with the usual transform and visibility rules. Require the expected blocking part and check the returned distance. An unobstructed ray or invalid buffer range returns `NONE_U32` and `HUGE_T`. The directed probe applies no aperture exemptions.

For sampled coverage over a whole region, see [sightlines to a protected face](metrology/README.md#sightlines-to-a-protected-face).

## Locate a large turn

Call `crease_review.by_part` to rank raw angular findings separately within each part. Provide a bin for every part ID and a section rise of interest in millimetres. An incomplete table, missing bin or mismatched total fails the query. Each active bin gives total flagged length, the count above that rise, and the endpoints and angle of its worst edge. This is independent of corner matching. Keep the raw findings for small features too.

[Scene lint](lint/scene_lint.omg) and [loft lint](lint/visual_lint.omg) share the same angle calculation. After [crease review](lint/crease_review.omg), inspect `largest_rise` and `rise_mm` when `unexpected` is positive. Project both incident triangles into a plane normal to the edge. The distance from the projected edge to the chord joining the two opposite vertices measures local relief. For two 30° steps on a radius of 10 mm this is 1.340 mm. The measurement helps prioritize broad changes over tiny facets with the same angle. It depends on triangulation and does not measure deviation from design intent. The raw gate and the first unexpected witness remain available.

### Compare a projection with a physical section

Two triangles may project a large rise even though their far vertices lie at opposite ends of a short common edge. `crease_review.by_part` keeps that projection and also returns `common_mm`, `largest_common` and `common_above` for each part. These bound the largest rise that fits within both incident triangles at one station perpendicular to the edge. Inspect both witnesses. A neighboring triangle can continue either face beyond the section, especially on an otherwise flat panel.

The [section calculation](lint/visual_lint.omg) measures the two opposite vertices from the same welded endpoint. For a turn up to 90°, rise increases with each available span. Outside the two axial coordinates both spans change together. Between them, the derivative changes sign at most once. Bracket that maximum over the edge with 24 bisections, then take the larger span from each end of the bracket. For obtuse turns the field retains the original projection. Values use single precision in the edge table. They are diagnostics, with no change to angular findings, corner declarations or acceptance limits.
