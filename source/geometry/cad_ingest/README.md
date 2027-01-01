# `geometry/cad_ingest` — Reference CAD & Scan-to-Class-A Compiler

Pure-Omega (`reaches none`), zero-heap-allocation offline CAD ingestion, Class-A scan reconstruction, simplification, and runtime `FCAD` decoding pipeline.

## Directory Layout (Diablo Discoverability)

### Top-Level Shared Pipeline (`cad_ingest/`, 10 modules)
- [cad_asset.omg](cad_asset.omg) decodes the original quantized FCAD v1 payload and v2 float32 positions in millimetres. Version 3 retains v2 geometry and appends one byte of [static visibility](../../platform/headless/solid/README.md#local-visibility-for-real-time-views) per split vertex. Version 4 appends the corresponding seated visibility channel. Consumers that only need geometry can ignore both channels after checking the complete length. Call `fits_destination` with a parsed header, existing cursor counts and the available vertex and index slots. Both [loft decoding](cad_asset.omg) and [direct scene append](../../rendering/mesh/cad_emit.omg) reject a capacity overflow before writing any split vertex or index. Payload errors during decoding can still invalidate a partial append.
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
- `step/earclip_2d.omg` — Hole-bridging 2D ear-clipping triangulator for trimmed planar faces.

### Offline Scan Exterior Extraction & Shell Helpers (`cad_ingest/skin/`, 2 modules)
- `skin/exterior_3d.omg` — Multi-view 3D raycast exterior triangle classifier used offline to strip internal ribs/bosses from raw 1:1 OEM scans prior to fitting clean `solid_kernel` master solids.
- `skin/shell_thicken.omg` — Offset shell thickening & boundary rim stitching helper.
