# `geometry/cad_ingest` — Reference CAD & Scan-to-Class-A Compiler

Pure-Omega (`reaches none`), zero-heap-allocation offline CAD ingestion, Class-A scan reconstruction, simplification, and runtime `FCAD` decoding pipeline.

## Directory Layout (Diablo Discoverability)

### Top-Level Shared Pipeline (`cad_ingest/`, 10 modules)
- [cad_asset.omg](cad_asset.omg) decodes the original quantized FCAD v1 payload and v2 float32 positions in millimetres. Version 3 retains v2 geometry and appends one byte of [static visibility](../../platform/headless/solid/README.md#local-visibility-for-real-time-views) per split vertex. Version 4 appends the corresponding seated visibility channel. Consumers that only need geometry can ignore both channels after checking the complete length. Call `fits_destination` with a parsed header, existing cursor counts and the available vertex and index slots. Both [loft decoding](cad_asset.omg) and [direct scene append](../../rendering/mesh/cad_emit.omg) reject a capacity overflow before writing any split vertex or index. Payload errors during decoding can still invalidate a partial append.
  - Both consumers share `placed_vertex` for position, normal and frame conversion. Pass the parsed header and the same immutable `AssetFrame` for every record. Use the per-axis header span divided by 65,535 as the quantization scale. The float versions ignore that scale. Their three coordinates are read through two six-byte windows, without a scratch image.
  - The embedded reader checks the magic, version, counts, encoded length, available storage and each triangle index. It expects an already validated alphabet. For compatibility random byte reads still map unknown sextets and padding to zero. Do not use this interface for input validation. [CadIngestTests](../tests/cad_ingest/cad_ingest_test.omg) exercise each alignment, every alphabet value, a truncated payload and an out-of-range index.
- `scan_denoise.omg` — Raw binary `.stl` grid-voxel vertex clustering & QEM quadric primitives.
- `bilateral_denoise.omg` — Edge-preserving bilateral face-normal denoising + vertex refitting.
- `qem_simplify.omg` — Normal-flip-protected Garland-Heckbert QEM simplification with crease/boundary locking.
- `crease_emit.omg` — Crease-angle-split area-weighted normal emitter (`LoftVertex`) + Bank-Smith anti-sliver triangle quality guard.
- `trademark_erase.omg` — Bounding-box OEM logo/trademark plane-flattening patcher.
- `fa_qem.omg` — Guided normal filtering, multi-tolerance hole detection & Duvdivan cross-part vouching, and feature-aware QEM with anti-sliver protection.
- `hybrid_skin.omg` — Form-error region classification, G1 blended-normal skin fairing, analytic cylinder bore splicing, and pull-axis parting heightfield.
- `bore_liner.omg` — Analytic N-sided manifold cylindrical bore sleeve liner sealing laser-scan dropout cracks.
- `seam_fair.omg` — 1D Taubin open parting-seam curve fairing, planar parting-lip snapping, and 1-ring boundary-adjacent tangential relaxation.

### ISO 10303-21 STEP AP214 B-Rep Compiler (`cad_ingest/step/`, 5 modules)
- `step/step_import.omg` — Pure-Omega STEP AP214 entity & compound-entity (`BOUNDED_SURFACE`, `B_SPLINE_SURFACE`, `RATIONAL_B_SPLINE_SURFACE`) parser.
- `step/step_tessellate.omg` — `ADVANCED_FACE` B-Rep dispatcher (`PLANE`, `CYLINDRICAL`, `CONICAL`, `SPHERICAL`, `TOROIDAL`, `B_SPLINE_SURFACE`) with multi-loop inner holes.
- `step/step_analytic.omg` — Analytic conical, spherical, and toroidal surface tessellators with dual `[0,2pi)/[-pi,pi)` minimal angular span resolution.
- `step/step_bspline.omg` — Clamped Cox-de Boor NURBS/B-spline surface evaluator with boundary-loop UV trimming.
- [step/earclip_2d.omg](step/earclip_2d.omg) triangulates trimmed planar faces after bridging the holes. A hole's coordinate bounds exclude strictly more distant bridges. Ties retain the original interior-sector rule. After a capacity check, one backward move opens the hole span in place without two temporary coordinate buffers. It visits ears in ring order. Removing a vertex relinks its neighbours and clears only their cached tests. A rejected triangle stays rejected while its blocking vertex remains in the ring and its corners stay unchanged. A reflex tip acts as its own blocker. Coincident bridge occurrences have distinct source indices. Each block of 16 original points has conservative bounds and live bits. A block is omitted only when the largest signed area at a supporting corner misses a triangle half-plane with the original area tolerance. At the 3,072 point limit the live blocks use 7,688 bytes and the linked ring uses 36,864 bytes. The ring needs 24,576 more stack bytes than the previous compacted index list. The [regressions](../tests/cad_ingest/cad_ingest_test.omg) include a nearly collapsed ear with an obstructing point just outside its coordinate box. Run `omega build --offline --compare-tests --group CadIngestTests::run --psi-work-budget 600000000 source/geometry/build.omg`.

### Offline Scan Exterior Extraction & Shell Helpers (`cad_ingest/skin/`, 2 modules)
- `skin/exterior_3d.omg` — Multi-view 3D raycast exterior triangle classifier used offline to strip internal ribs/bosses from raw 1:1 OEM scans prior to fitting clean `solid_kernel` master solids.
- `skin/shell_thicken.omg` — Offset shell thickening & boundary rim stitching helper.
