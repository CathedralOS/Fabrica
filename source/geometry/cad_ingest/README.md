# `geometry/cad_ingest` — Reference CAD & Scan-to-Class-A Compiler

Pure-Omega (`reaches none`), zero-heap-allocation offline CAD ingestion, Class-A scan reconstruction, simplification, and runtime `FCAD` v1 decoding pipeline.

## Directory Layout (Diablo Discoverability)

### Top-Level Shared Pipeline (`cad_ingest/`, 10 modules)
- `cad_asset.omg` — Compact quantized `FCAD` v1 binary/Base64 codec + spatial-hash vertex welder (`< 0.01 mm` fidelity, `< 2 ms` zero-alloc Wasm decode).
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

### Scan-to-Class-A Analytic Skin & Marching-Squares Reconstructor (`cad_ingest/skin/`, 4 modules)
- `skin/skin_cuts.omg` — `SkinConfig`, `SkinCut` (`CUT_CIRCLE`, `CUT_RRECT`, `CUT_VENTS`, `CUT_CRESCENT_VENTS`, `CUT_ERASE`, `CUT_POCKET`, `CUT_SEAM_ARCH`), and shared grid helpers.
- `skin/skin_raster.omg` — Binary `.stl` mold-pull `(X, Z)` heightfield rasterizer, X-symmetry, outside flood-fill, and 8-pass Chamfer+Gaussian C2 outer silhouette SDF.
- `skin/skin_fair.omg` — SOR harmonic cutout/trademark inpainter, parting-seam & mold-line side-port arch builder, second-order tangent-plane bilateral Class-A fairing, and rim smoothing.
- `skin/skin_emit.omg` — Canonicalized 6-step Marching-Squares polygon clipper & watertight 2-manifold hollow shell emitter.
