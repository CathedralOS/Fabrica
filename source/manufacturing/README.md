# Manufacturing Exports (`source/manufacturing/`)

Select an export below or start at `build.omg`.

| Door | Purpose | Modules |
| --- | --- | --- |
| [`archive/`](archive/) | Read and write stored ZIP32, direct Gerber and drill packages | `crc32.omg`, `zip32.omg`, [Reader](archive/stored.omg), [Plotter](archive/fab_pack.omg) |
| [`three_mf/`](three_mf/) | 3MF container, print-bed plates, shell & XML writers | `three_mf.omg`, `three_mf_shell.omg`, `three_mf_xml.omg`, [Job writer](three_mf/plate_3mf.omg), [Bed plan](three_mf/bed.omg), [Package members](three_mf/opc.omg), [Object inventory](three_mf/objects.omg) |
| [`mesh/`](mesh/) | Exact position welding, binary STL and Wavefront OBJ exporters | `stl.omg`, `obj.omg`, `weld.omg`, [recover.omg](mesh/recover.omg) |
| [`cad/`](cad/) | Analytic STEP AP214 & dimensioned SVG blueprints | [Validated drilled stock](cad/drill_plate.omg), `step_ap214.omg`, `solid_step.omg`, `svg_blueprint.omg` |
| [`tests/`](tests/) | Export verification tests | [ZIP and CAM tests](tests/archive_test.omg), [Gauge tests](tests/drill_plate_test.omg), `blueprint_step_test.omg`, `three_mf_test.omg` |

## Plan separate build jobs

The plate writer takes a shared vertex and index pool and 1–16 named parts.
Keep each part's indices in global vertex coordinates. Pass millimetre
positions to `plan_mm` and `write_mm_job_3mf`. For centimetre lofts use
`plan_cm` and `write_cm_job_3mf`. Both use the same [bed](three_mf/bed.omg)
in micrometres. For example, given millimetre vertices and an output buffer,
a caller can plan a 300 mm build volume with 6 mm clearance and write
the first job as follows.

```omega
use three_mf/bed.omg;
use three_mf/plate_3mf.omg as plate;

// Inside the caller
let machine_bed: |bed|::Bed = |bed|::Bed {
    x_um: 300000, y_um: 300000, z_um: 300000, margin_um: 6000, gap_um: 6000
};
let plan: |bed|::Plan = |plate|::plan_mm(verts, indices, parts, machine_bed);
let bytes: u64 = match plan.valid {
    true -> |plate|::write_mm_job_3mf(verts, indices, parts, machine_bed, 0u64, out),
    false -> 0u64
};
```

For each job index from zero to `job_count - 1`, save the returned number
of bytes as a **separate archive**. A zero byte count is a failure.
`jobs[i].first` and `count` identify the contiguous part range in input
order. The writer recomputes placements from current geometry. Keep inputs
unchanged between jobs. Invalid plans have no jobs. Check `issue` and
`failing_part` for an invalid or oversized part.

The planner uses the axis-aligned bounds at the XML nanometre precision.
It translates each part's minimum Z to zero, reserves the XY margin
on all four sides and fills rows in order with the requested minimum gap.
It never rotates parts. This deterministic shelf layout can use more
beds than an optimized arrangement. Check supports, adhesion, walls and
slicer clearances separately. The older `write_mm_plate_3mf` and
`write_multi_part_plate_3mf` emit a **combined layout only** with no bed
fit guarantee. See [BedTests](tests/bed_test.omg) for a multi-job example.

## Check a stored plate

Pass the written bytes of a [print plate](three_mf/plate_3mf.omg) to
[objects.inspect](three_mf/objects.omg). Require `valid`, the expected
`count` and `named` for each zero-based index in build order. Supply
XML-escaped name bytes, e.g. `A &amp; B`. The reader checks the stored
ZIP32 headers and CRCs, fixed content types and relationships, object
framing, and matching build IDs for 1–16 parts. It accepts Fabrica's
canonical plate layout only. Numeric fields, mesh validity and print
suitability require separate checks.

## Exchange a swept section

For constant-section stock, pass the [validated line and arc
contour](../geometry/solid_kernel/sections/README.md#sweep-a-constant-section-with-true-arcs),
a rigid start frame, positive sweep length in mm and part identifier
to [section_step.write](cad/section_step.omg). Allow 1–48 ASCII letters,
digits, hyphens or underscores in the identifier. A zero byte count
rejects the operation. Discard any partial bytes. Provide adequate
storage and reserve 1e−5 to 1e6 mm for the sweep length.

The AP214 writer emits a closed solid in the supplied frame. Each line
produces a planar wall, each circular arc a trimmed cylindrical wall
and each through bore two half cylinders. Both caps and their neighbors
share the same curved edges. An outline of N edges and H bores should
read back as N + 2H + 2 advanced faces. Points, directions and radii
use up to nine decimal places. This is a serialization precision.

For [headless publication](../platform/headless/solid/section_export.omg)
the writer checks the file structure, face count, one solid and one
closed shell before writing and recording a receipt. Also open the
result in a separate CAD system. Check the solid, orientation, bore
axes and radii, bounds in the assembly and volume against the net
profile area times its sweep length. Check the stock left at the
process limits separately.

Run [section export tests](tests/section_step_test.omg) with
`omega build --offline --compare-tests --group SectionStepTests::run source/manufacturing/build.omg`.

## Bare-board Gerbers and machining

Use [fab_pack.write_board_zip](archive/fab_pack.omg) for a board without sourcing or placement instructions. Provide a mutable byte buffer. A zero return means an export failed. Two layers produce nine members, four layers eleven. Both stacks include every copper layer, two masks, two legends, the profile and two Excellon files.

* `pth-drill.drl` contains plated holes and G85 slots. `npth-drill.drl` contains mechanical holes. Both use metric coordinates, independent tool tables and the Gerber origin. An unused class gets a file with no hits. Remove any earlier combined `drill.drl` from the job to avoid double drilling.
* Pass only the written bytes to `verify_board_zip(board, pitch_um, bytes)`. The [stored ZIP reader](archive/stored.omg) checks the directory, unique names, local records, lengths and checksums in the single-disk, uncompressed subset Fabrica emits. The [electrical inspection](../pcb/cam/readback/README.md) then decodes the archived copper and both drill classes. Always report sample pitch. Presence and CRC checks alone cannot verify a profile, mask or legend.
* Use `matches_layout(reimported, bytes, scratch)` with a board read back from an independent document. This reproduces the profile, copper and mask plots byte for byte and matches drill hits by class, tool diameter and endpoints. It requires consistent plot order for Gerber layers. Tool numbering and drill order can differ. Check printed legends visually. Verify the process limits and tolerances separately.
* Migrate the retired `write_gerber_zip` and `verify_gerber_zip` calls to `write_board_zip` and `verify_board_zip`. Count members with `BOARD_ENTRIES_2L` or `BOARD_ENTRIES_4L`. Use a clean directory so old BOM, placement or paste files cannot enter the new job. The headless CLI, samples and board workbenches emit bare-board ZIPs.
* Generate [assembly records](../pcb/cam/plot/README.md#assembly-records) separately after component verification. Board data alone cannot supply an order. The former automatic BOM and placement CSV writers have been removed.

```sh
omega build --offline --compare-tests --group ArchiveTests::run --psi-work-budget 750000000 source/manufacturing/build.omg
```

For a through-drilled rectangular fixture, supply a `StepPart` and minimum edge and inter-hole web in integer micrometres to [drill_plate.write](cad/drill_plate.omg). Inspect `issue` before using the returned byte count. The exporter writes analytic AP214 cylinders and checks the shell and surface counts. Verify the resulting stock and seating path independently in the assembly.

## Recheck an installed FCAD asset

Use [recover.exact_fcad](mesh/recover.omg) for a closed solid in archived millimetres. It validates canonical base64, v2–v4 float32 positions, both declared visibility lengths when present, exact bounds and original triangle count. It [welds](mesh/weld.omg) equal positions across shading seams. Success requires finite, nondegenerate paired triangles, positive total signed volume and one connected fan for every welded vertex. Failure resets the solid header to an invalid, unpaired state. This checks indexed topology. It does not certify self-intersection freedom or require one connected component.

For headless tools, [solid_arena.slot_from_fcad](../platform/headless/solid/solid_arena.omg) provides this check with existing command scratch. For smaller callers, size the decode array for the welded vertex count. Size the remap for the render vertex count and supply a power-of-two weld table at least that large. Reserve one solid position per welded point, three indices and halfedges per triangle, a freeform surface slot, triangle metadata and [pairing_slots](../geometry/solid_kernel/core/solid_core.omg) hash entries. Use [recover.from_fcad](mesh/recover.omg) for diagnostics, including open-edge counts and legacy quantized v1 archives. Its verification report alone does not enforce the full archive checks.

The result contains the exported triangles in their unposed frame. Recovering an asset cannot restore its construction features, material assignments or analytic surfaces. Apply the assembly transform separately. No epsilon merge is applied. Restore and label each critical part separately so a failed check can name the colliding pair.

To append a component to a print job, use [weld.append_fcad](mesh/weld.omg). Supply the placement and unit conversion once. Include space for **distinct placed positions per component** in the output array. Budget the full triangle stream and one map entry per split source vertex, with at least as many hash slots rounded up to a power of two. Reuse the map and slots across appends. A seam that repeats the final stored point still fits when the output is full.

The reader accepts canonical v1–v4 archives. Two positions merge only when all three coordinates compare equal after the placement and float32 conversion. It keeps the first normal and UV and checks every index against the source count. It rejects a face whose corners coincide after welding. On failure, discard the tail and handle cursor overflow. Earlier components stay intact. The same coordinate in two different components remains two vertices. For topology and bounds validation on an exact archive use the recovery check above.

[Tests](tests/recover_test.omg) exercise unit scale, split normals, all four version policies, split seams, missing faces, collapsed triangles, orphan points, pinched vertex fans, malformed visibility data, invalid references, overlapping components and exhausted output, remap and weld storage. Run `omega build --offline --compare-tests --psi-work-budget 100000000 --group RecoverTests::run source/manufacturing/build.omg` from the repository root.

## Print artwork

Use [print_mask](cad/print_mask.omg) for a 1:1 SVG transfer on a planar face. Call `start` with the physical stock dimensions in millimetres. Call `begin` with a 24-bit RGB swatch, `contour` for each positive-area sketch including counters and `seal` to finish an even-odd path. Repeat for other shapes and colours. Coordinates are relative to the sheet centre with +Y up. The writer converts the coordinates to SVG and rounds to a micrometre. Reject the whole file if a call fails or `finish` returns zero. [Tests](tests/print_mask_test.omg) cover scale, orientation, counter registration and clipped, incomplete or empty work.

Check the planar seat and edge clearance in the design. RGB swatches give intended appearance. The printing process, colour matching and allowable line width need separate qualification.

## Print a two-colour identification label

Build a [print_bands.Plan](cad/print_bands.omg) with integer µm dimensions. Start with `open`, add `blank`, `text` or `bars` bands, then call `finish` to fill any remainder. Check each result. The origin is the top left of the printed face. Each tile fills a disjoint rectangle, so the same plan can drive a single planar material surface without depth offsets. Allocate up to 1536 tiles in caller storage. Pass the completed plan and the stock and ink colours to [print_mask.proof](cad/print_mask.omg) for a physical-size SVG. The SVG shows the stock as a solid ground and the ink as the second path.

The [grid type](cad/grid_font.omg) accepts capital letters, numbers, hyphens and spaces in a text band. Basic [Code 39](cad/code39.omg) uses 3∶1 widths, one narrow space between symbols, at least ten narrow widths of quiet zone at either end and no optional check character. Supply the raw payload without guards. Both inputs are limited to 64 characters. See [MaskTests](tests/print_mask_test.omg) for the start pattern, minimum stock width and rejection cases. Qualify print gain, contrast, quiet zones and readability with the intended process and scanner.

## Print and cut a planar label

Use [print_bands](cad/print_bands.omg) to cover a rectangular area in micrometres. Start with `open`. Set `colors` for subsequent rows of text and bars or supply a palette and a complete row of zero-based indices to `stripe`. The cell pitch must divide the field width exactly. Close with `finish`. The plan keeps the colour of each merged run.

For assembly, call `coalesce` once on the finished rows before emitting any rectangles. It consumes that plan in place. It joins touching vertical neighbours only when both horizontal boundaries, RGB value and ink role match exactly. Every output extent stays in integer micrometres. The operation walks the rows in order with one 16-bit scratch index per input tile. A clipped or unclosed row invalidates the result. Keep the original plan for exports that need row order. `finish` leaves that order intact.

For a two-colour rectangle, `print_mask.proof` uses the supplied paper and ink pair. For shaped stock, [on_stock](cad/print_mask.omg) writes the actual run colours. Pass a convex CCW die in millimetres and its translation relative to the sheet centre. The printed field must span two straight vertical edges. Specify its top left relative to the same centre, with Y up. Generate the cutting file with the same arguments and `outline_only` true. Its filled silhouette defines a single outside cut. Print at actual size. Choose bleed, ink, finish and cut tolerances with the supplier.

Use the same die and each tile's RGB value for [assembly](../rendering/parts/adhesive.omg). Check mixed rows, registration and small output buffers with [MaskTests](tests/print_mask_test.omg).
