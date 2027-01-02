# PCB & Multi-Board EDA (`source/pcb/`)

Start with `build.omg` or select an operation.

`Board` has room for 192 distinct nets. Use `MAX_NETS` from [core/board.omg](core/board.omg) when sizing per-net scratch. Each record is 24 bytes. The live [signal mask](core/signal_mask.omg) still reports IDs 1 through 63 only. Higher IDs are inactive in that view and retain their full identity in CAM and connectivity tests.

| Door | Purpose | Modules |
| --- | --- | --- |
| [`core/`](core/) | Board data, package footprints, netlist binding, interconnects, live signal masks | `board.omg`, [board profile](core/profile.omg), [segment distances](core/segments.omg), `domains.omg`, [package geometry](core/packages.omg), [catalogue suggestions](core/catalog.omg), `layouts.omg`, `netlist_bind.omg`, `signal_mask.omg`, `interconnect.omg` |
| [`footprints/`](footprints/) | Pin geometry, folded strip and land fit | [bare contact banks](footprints/contact_bank.omg), [rectangular QFP](footprints/qfp.omg), [gull-wing leads](footprints/gullwing.omg), [polarised SMD cans](footprints/electrolytic.omg), [drilled contact area](footprints/bearing.omg), [tests](footprints/qfp_test.omg) |
| [`router/`](router/) | [Dense two-face routing](router/dense/README.md), [local via escape](#move-routing-vias-off-surface-lands), Manhattan and wavefront routing | `router.omg`, `router_clearance.omg`, `router_grid.omg`, `router_strategies.omg` |
| [`kicad/`](kicad/) | KiCad `.kicad_pcb` lexer, parser, and emitter | `kicad.omg`, [PADS schematic terminals](kicad/pads.omg), [IPC-D-356A readback](kicad/ipc356.omg), [edge reconstruction](kicad/profile.omg), `kicad_emit.omg`, `kicad_lex.omg`, `kicad_parse.omg`, `kicad_parse_footprint.omg`, `kicad_parse_items.omg` |
| [`cam/`](cam/) | Exact integer DRC, copper connectivity, RS-274X Gerbers, vector silkscreen and [reviewed assembly records](cam/plot/README.md#assembly-records) | `drc.omg`, [routed perimeter](cam/perimeter.omg), [through cuts](cam/rework.omg), `connectivity.omg`, [contact states](cam/contacts.omg), [membrane contacts](cam/membrane.omg), [artwork and drill checks](cam/plot/README.md), [post-pour readback](cam/readback/README.md), `gerber.omg`, `gerber_verify.omg`, `silk_font.omg` |
| [`presets/`](presets/) | Reference multi-board presets | [handheld](presets/handheld.omg), [placement](presets/placement.omg), `concert_boards.omg` |
| [`tests/`](tests/) | Pure-Omega Psi + native parity test suite | [profile agreement](tests/profile_test.omg), [contact tests](tests/contacts_test.omg), [plane artwork](tests/plane_artwork_test.omg), [electrical readback](tests/readback_test.omg), `board_test.omg`, `connectivity_kicad_test.omg`, `eda_advanced_test.omg`, `netlist_bind_test.omg`, `packages_test.omg`, `concert_boards_test.omg` |

## How pair clearance is checked

[check_board and check_drills](cam/drc.omg) share a [candidate index](cam/neighbors.omg). Each scan builds it from the actual board in 22,280 bytes of local storage with the current limits. Pad, trace, via and hole IDs remain in that order. The two 32-bin projections use closed intervals in doubled micrometres, enlarged by half of the requested clearance on both objects. A plated feature includes the extents of both its land and its tool, including the odd micrometre of an offset diagonal slot. If either projection is disjoint, the two features cannot violate clearance. On overlap the normal exact copper, cut and same-net drill predicates still decide the result. Invalid counts and out-of-domain bounds disable pruning for the affected scan or feature.

Run `omega build --offline --compare-tests --group NeighborTests::run --group BoardTests::run --group ToolPathTests::run --psi-work-budget 500000000 source/pcb/build.omg`. The [pair tests](cam/neighbors_test.omg) force the same layout into a single bin so every pair visits the original geometric predicate. They compare counts and first witnesses against ordinary binning and exercise exact bin tangencies, 64-bit word boundaries and overflow fallback.

## Move routing vias off surface lands

Use [land_clearance.inspect](footprints/land_clearance.omg) on the board’s plated drills and actual rectangular pads. The report counts pad/barrel pairs, including same-net copper on either face. It distinguishes drill hits, land contact with the annulus, and a requested edge-to-edge gap in µm. The gap is measured from copper. Budget any mask expansions separately. [bearing.inspect](footprints/bearing.omg) measures how much of a particular lead's contact remains over metal.

On a copy of a connected layout call [escape.fanout](router/escape.omg) with the default feeder width and minimum pad-to-annulus gap in µm. It tries four axial exits per overlapping land in via order. The original routes stay fixed. Centreline attachments can extend to the new location on either face with their existing widths. New feeders without attached tracks use the supplied width. A blocked site stays in place. Discard the result if `passed` is false, as other sites may have moved.

This pass handles ordinary round routing vias on two or four layers with rectangular outlines and rectangular notches. It preserves assigned plane membership. Plated component slots are fixed obstacles. Even on the same net the routing barrel must clear the whole land, including any copper offset. A slot without a valid owner rejects the board before routing. Routed perimeter loops and shared mask windows remain outside its scope. It moves overlapping sites only, so rerun the requested gap survey even on success. Check DRC, model connectivity and plotted copper separately. Verify plane continuity after refill, return paths, timing, current and process tolerances before manufacture.

Run `omega build --offline --compare-tests --group EscapeTests::run source/pcb/build.omg` for [cases covering blocked routes, opens, shorts and same-net holes](router/escape_test.omg).

## KiCad schematic and board readback

The ordinary [KiCad API](kicad/kicad.omg) assumes 200 µm minimum trace width and 200 µm copper clearance on import. For a reviewed process use `emit_kicad_pcb_with_limits` and `parse_kicad_pcb_with_limits`. These carry both positive integer minima as `Fabrica.MinTraceUm` and `Fabrica.MinClearanceUm` properties. Reject a missing, duplicated or malformed field. Compare both returned limits with the approved inputs before running DRC. A KiCad project has separate rules. These properties cannot configure its net classes or establish a shop's capability.

Export the schematic with `kicad-cli sch export netlist --format pads -o design.pads design.kicad_sch`. Use `pads.extract` to read the selected reference’s connected decimal terminals in file order. `pads.matches` compares each terminal to its signal name, including case and polarity notation. Pass the original bytes while inspecting the output. Require `ok` and check the terminal inventory before comparing to the board. The KiCad subset requires whitespace-free signal names and a numeric pin of one to nine digits on the selected reference. Signals can wrap across lines. The part descriptions and unselected terminal names are ignored.

Run `omega build --offline --compare-tests --group PadsTests::run source/pcb/build.omg` for the schematic reader.

Export a board with `kicad-cli pcb export ipcd356 -o design.d356 design.kicad_pcb` using KiCad 10. Pass the bytes, exact reference (up to six bytes) and a caller-owned slice of [TestPoint](kicad/ipc356.omg) to `ipc356.extract`. Inspect the output only when `ok` is true. A missing component, insufficient capacity, invalid selected point or incomplete file fails the query. Use `line` for the one-based failure location.

- Read the fixed 80-column KiCad 10 IPC-D-356A subset with CUST 0 and LF or CRLF. It includes plated, surface and unplated points. The reader checks the document structure and the selected records. The caller determines the required count, pin identities and allowed duplicates, including repeated shielding or unnumbered tooling.
- Keep the original file alive for `matches(bytes, point.net, expected)` and `point.pin`. A nondecimal or absent pin has `number = -1`. Check names against this export, accounting for sanitization, case folding and length limits. NNAME aliases use their declared value. An ordinary name with no alias retains its own spelling.
- Coordinates use the IPC frame with positive Y up. Each 0.0001 inch tick is exactly 2.54 µm. Each coordinate and dimension is rounded to the nearest integer µm, allowing up to 1.77 µm total discrepancy against continuous geometry. Preserve the source origin and rotation when cross-checking drills.
- The pad record describes nominal access and mask flags. Inspect actual mask and copper plots, cut and drill files, stackup and continuity independently. Mask graphics, slot endpoints, radii, trace connectivity and 3D contact preload cannot be inferred from this data.

Run `omega build --offline --compare-tests --group Ipc356Tests::run source/pcb/build.omg` for [parser regressions](kicad/netlist_test.omg).

## Direct wire terminations

Choose [`WIRE_TERMINAL`](core/board.omg) for wires soldered straight into
plated holes. Set a placement rectangle, a positive footprint ID and an
outer layer. Leave part ID and component height at zero. Attach at least
one uniquely numbered plated pin. Surface lands and mechanical holes
require their own footprint. Keep the cable and solder envelope in the
assembly. A populated connector still takes its own component kind, part
and placement.

The [regression](footprints/contact_bank_test.omg) checks one mask opening
per pin on each face, plated drill output, empty paste, KiCad readback
and rejection of component installation. The [KiCad writer](kicad/kicad_emit.omg)
marks these sites for exclusion from position and bill-of-materials
exports. The site remains in Fabrica’s footprint inventory and contributes
no component body to the 3D assembly.

## Bare contact banks

For card fingers and test contacts with a common rectangular mask opening, choose `CONTACT_BANK` on one outer layer per footprint. Set the footprint centre and positive even dimensions to the **finished mask opening** in micrometres, with zero body height. Give every pad a unique pin, a positive net ID, its own copper bounds and the same layer as the footprint. Name and number the banks independently on opposite faces. The board owns the terminal count. No nominal package, lead set or plating specification is inferred.

- [Window validation](footprints/contact_bank.omg) checks pad centres and excludes unrelated copper, traces, holes and other openings. Run [DRC](cam/drc.omg) on the whole board. Preserve at least the mask expansion between traces and the opening. Terminate traces in the covered part of a land. A window can reach the routed edge while the normal copper clearance still applies to each land.
- [CAM](cam/plot/assembly.omg) and [KiCad](kicad/kicad_emit.omg) expose one exact rectangle per bank. The pad tails can extend under the mask. Individual land apertures, stencil openings, package bodies and purchase lines are suppressed. KiCad receives unrotated `connect rect` pads, each with only its copper layer, and a filled mask rectangle. Re-import the generated subset and check exported Gerbers for the actual mask, finish and edge treatment.
- Keep ordinary legacy references such as `EDGE1` unchanged on older products. Their prior catalogue and mask behaviour remains available. Select the bank kind explicitly on new designs.

Run `omega build --offline --compare-tests --group ContactBankTests::run source/pcb/build.omg` for [CAM and interchange regressions](footprints/contact_bank_test.omg).

## Rectangular quad flat packs

Use [qfp.land](footprints/qfp.omg) for centred rows of copper lands. Work in integer micrometres with X to the right and Y up on the component side. The first pin is on the bottom row at left, followed by the rest of the bottom row, right side, top row and left side. Supply counts **per edge**, pitch, distance from centre to each pair of rows and the narrow and long land dimensions. Reject a zero count or invalid land. Adjacent bounding boxes need positive separation and centred rows must fall on the micrometre grid.

For [gullwing.seat](footprints/gullwing.omg), pass the nominal package, pattern, actual centre and pad. The lead exits the body at the pitch station and descends from the knee to the heel. The foot runs to the toe at copper height. Give the end of the upper flat, the start of the landing, its toe, the inside bend radius and stock thickness. The solver finds the common internal tangent of the two bends. The opposite strip face stays one thickness away along the surface normal. Invalid roots, overlapping tangencies, reverse slopes or unsupported feet fail the check.

For uneven spacing use [gullwing.registered](footprints/gullwing.omg) with a fixed lead root, the body centre and the actual board pad. Use one cardinal normal, plus the offset along the package wall in positive board X or Y. The centre-to-heel and centre-to-toe checks use the dimensional limits of the actual rectangular land. Supply roots independently of the measured board.

Read signed side, heel and toe margins in micrometres. Check actual pin identity and mounting layer separately. [Section stations](footprints/gullwing.omg) include both tangencies and the midpoint of each bend. These dimensions describe nominal formed geometry. Qualify stock, minimum bend radius, springback, tolerances and solder fillets with the manufacturer.

For a board with independent evidence, use [placement.quad](footprints/placement.omg) on a complete set of front surface points from the IPC reader. The pattern specifies rectangular **feet**. Give the oriented pattern ordinal corresponding to observed pin 1. The solver intersects all per-pin X and Y intervals for a single translation, with no independent adjustment of leads. Supply one scratch Boolean per terminal. Missing and repeated numbers, covered or non-SMD contacts and non-cardinal rotations invalidate the comparison.

`valid` means the comparison ran. Require `covers(fit, margin_um)` separately. A negative reserve is the least unavoidable edge overhang along that axis. The two pin numbers identify the limiting bounds. Coordinates are in the unscaled IPC frame and the centre may lie between micrometres. For arbitrary rectangular footprints accumulate `contact` into a zeroed fit after establishing unique pin correspondence. Neither operation resolves rounded corners, drills, mask expansion, joint strength or part sourcing.

[quad_survey.measure](footprints/quad_survey.omg) adds an independent least-squares pitch per bank of at least two pins. It reports the maximum residual along each row and its physical pin number. The local tangent follows the pin sequence and the normal points outward. Half the sum of opposite normal means gives their average row radius. The nominal pattern stays fixed for the returned `placement`. Read its sign even when the survey is valid. A fitted pitch describes the input and cannot establish lead tolerances.

[quad_gauge.project](footprints/quad_gauge.omg) takes the plan of a centred case and a measured lead underside. Enter integer micrometres from the wall, rounding the heel inward and toe outward. For an odd projected length the envelope grows another micrometre at the toe to keep the centre on the grid. Keep the heel rise as a separate datum. Only the plan projection is tested. The `coupon` operation encloses two projections with a requested allowance on each edge. It refuses a collapsed case clearance, an incompatible pitch, row gap or diagonal corner gap. Require a positive pad count and verify the whole board independently before ordering a gauge.

Run `omega build --offline --compare-tests --group QfpTests::run source/pcb/build.omg` from the repository root.

### Unpowered quad probe card

[probe_card.make](footprints/probe_card.omg) takes an empty board, a two-layer rectangular outline, one orientation bore, two QFP patterns and an even covered tail length. Give the outer probe row a larger radius and the same count and pitch. Use even pad dimensions. The card puts pin 1 at the lower end of the right bank and counts counterclockwise on the copper face. Every inner land has a separate outward trace at the specified minimum track width. A continuous mask window per bank exposes the specified contact length. Copper extends under the mask so the trace ends stay covered.

Require `make` success. For an imported card run `isolated` against the expected channel count, then `supported` against every intended test pattern. The latter intersects each inner pad with its actual mask window at the board centre, checking the remaining edge allowance for each pin. It needs contacts in pin order followed by probes in pin order. Recheck final artwork, drill location, pitch, coating and process limits before testing hardware. Run [ProbeCardTests](footprints/probe_card_test.omg) for the off-face, incorrect net and reduced opening controls.

## Drill capacity

One [Board](core/board.omg) stores up to 256 plated terminals and routing vias combined and 64 nonplated holes. The drill reader and substrate mesh share the 320 operation bound. The copper sampler admits all 64 holes plus eight outline notches. The tool table allows 32 distinct diameters per file. Verify the separate profile triangulation limit before requesting a drilled mesh. When embedding the board, derive storage from the current type size. The additional 32 hole and owner pairs require 512 bytes per board.

## Plated connector pins

Use [`add_through_pad`](core/board.omg) with a positive drill diameter, radial annulus, net ID and a `Pin` containing the footprint ID and terminal number. Use `add_via` for an unnumbered routing via. Each barrel occupies a single entry in `Board.vias` and gets one drill hit. `via_count` includes both kinds. `pad_count` counts rectangular surface pads. [Artwork rules](cam/plot/README.md) describe mask and paste treatment.

Declare each intentionally unused pin with [add_no_connect](core/netlist_bind.omg). This assigns a single schematic endpoint. Verification requires one matching pad or plated terminal on that net, with no trace, extra drill, pour or second terminal. Names alone never establish isolation. Keep independent clearance and connectivity checks on the output copper.

Resolve a unique surface or plated terminal with `pin_location`. Missing pins, repeated pins and aliases between surface and plated contacts cannot establish a connection. [Schematic binding](core/netlist_bind.omg), [cross-board links](core/interconnect.omg) and [ideal contacts](cam/contacts.omg) use the same resolution. Use `add_rectangular_pin` for a rectangular land and a centered round drill. Set both land dimensions wider than the drill. The reported annulus is the smaller side margin rounded down to integer micrometres.

Use [`add_plated_path`](core/board.omg) for a straight slot at any angle. Give both `ToolPath` endpoints and the axis-aligned copper land centre in absolute board micrometres. The native model preserves the signed travel through [G85 export](cam/plot/README.md) and [readback](cam/readback/README.md). Find the cutter with `tool_path(via, slot)` and copper with `land(via, slot)`. The KiCad subset exchanges round drills and axis-aligned ovals on unrotated rectangular lands. The board emitters return zero bytes for skew or half-grid strokes. Read the pad count in a KiCad import report as terminals parsed, including plated pads.

[Copper continuity](cam/connectivity.omg) counts terminals within each connected component. Routing vias can connect the layers but cannot serve as endpoints. For compatibility, `routed_nets` includes nets with exactly one terminal. Subtract `single_terminal_nets` to count connected nets with a peer. Verify the expected pins against the schematic independently. An omitted terminal can leave a net that is electrically continuous and functionally useless.

For connectors up to 128 positions, pass the expected one-to-one `Position` pairs to [interconnect.inventory](core/interconnect.omg). Build this list from the mating drawings independently of the signal assignment. Number each side separately. A physical match requires each expected terminal exactly once and no additional terminals on either footprint. Plate-only mounting posts with assigned pin numbers count as terminals.

A link can carry a subset of the signals for an unpowered fit test. Read `unmapped` and `conflicts` even when `physical` is true. Use `complete` to require all positions paired in the electrical map. It checks numbering only. Also require `verify_board_link` for the nets, supply levels, connectivity and DRC. Neither query proves physical alignment or compatibility with external equipment.

Run [terminal artwork](tests/profile_test.omg) and [binding tests](tests/netlist_bind_test.omg) from the repository root.

```sh
omega build --offline --compare-tests --group ProfileTests::run --group NetlistBindTests::run --psi-work-budget 300000000 source/pcb/build.omg
```

## Switches and jumpers

Run [copper continuity](cam/connectivity.omg) and [DRC](cam/drc.omg) first. They see the board before parts close conductive paths. To check a given state, pass [contacts](cam/contacts.omg) the reference designator and two pin numbers for each ideal contact, with its closed flag. Declare required or forbidden paths between net IDs. The report stops at the first mismatch and records the path. Empty queries, unresolved terminals including open switches, ambiguous identities and overflow invalidate the check. [Tests](tests/contacts_test.omg) demonstrate two series contacts joining three nets.

Repeat for other switch positions. Only explicitly supplied contacts conduct. This model does not infer pin pairs, solve current, model leakage, validate a switch rating or inspect exported copper.

## Unpowered fixtures

Use [`emit_fit_gauge`](kicad/kicad.omg) with a board and a single perimeter loop in integer micrometres. Supply parallel X and Y arrays with the origin at the bottom left. Do not repeat the first point. The writer flips Y for KiCad and emits the mechanical drills with no active nets, traces or pads with copper. It specifies zero copper in the stackup so KiCad's board-only STEP export preserves the finished thickness. Check the profile for self-intersections and drill-to-edge clearance in KiCad, then reopen the STEP solid and measure the stock. Use the original geometry for true arcs when the polygonal approximation is too coarse.

## Board coordinates and cutouts

The origin is the lower-left corner of the board's bounding rectangle. Positive Y runs up the board. Gerber, Excellon and the placement model use that frame. Both KiCad writers convert to top-left coordinates. The reader converts back by subtracting the smallest X and reflecting Y from the largest Y. This applies to footprints, pad offsets, vias, traces, mechanical holes, zones and edge cuts. Files emitted with the older unreflected coordinate convention need review before reuse.

[The contour builder](core/profile.omg) orders a counterclockwise exterior and clockwise internal windows. It supports up to eight separated rectangular cuts in any order. Each cut may remove a corner, a segment of one edge, or an internal rectangle. Touching or overlapping cuts and cuts spanning the entire board fail. The KiCad reader reconstructs the supported line profiles and compares every segment to the rebuilt contour. This subset cannot reconstruct arbitrary routed arcs. Use the reviewed mechanical source when those features matter.

### Routed boards

For a nonrectangular board, call `set_perimeter` from [board.omg](core/board.omg) with 3–128 ordered vertices in integer micrometres. Omit the closing point. Use one simple counterclockwise loop spanning the full declared width and height. Do not combine it with rectangular notches. The profile builder rejects repeated vertices, overlapping segments, self-intersections and reversed loops. Use `profile::for_board` to consume the complete contour. The rectangular-only `profile::build` takes the smaller `BoardOutline` alone.

For a guided card, call [`profile::band_x`](core/profile.omg) with the result of `profile::for_board` and the two Y limits in board micrometres. It clips each edge against the closed insertion band and rounds the low and high X coordinates outward to whole micrometres. Equal limits select a single section. Invalid profiles, reversed limits and empty intersections return an invalid span. The envelope includes gaps between separated fingers, so check bearing material separately.

Use `profile::band_y` for a key entering from negative Y. Expand the X limits of the key by the allowed lateral play, then require a valid span and check `low_um` against the seated depth plus clearance. This measures the first obstruction along the entire stroke, including sloping walls and rounded ends. Testing only the notch centre misses both. A separated internal hole cannot clear the material ahead of it.

The [perimeter check](cam/perimeter.omg) tests every track capsule, annulus, mechanical drill, rectangular land and zone against the edges and tests containment with a half-open ray. Entire zones must fit inside the profile. Package boxes use the board's minimum clearance. Specify an equal or larger clearance to the edge for artwork and drilling. A threshold match passes. This check runs in the board DRC and before copper and Excellon output. It supports up to 1 m per board side, 100 mm capsule diameter and 50 mm edge allowance. Inspect the first failing kind and zero-based index in the perimeter report.

To check a post that passes through the board plane, build `profile.for_board` once and pass it to [perimeter.excludes_disc](cam/perimeter.omg) with the axis, outside diameter and required radial gap in board micrometres. The whole disc must clear the stock, including the ends of a routed notch. Exterior and interior cutouts both count as free space. Exact equality meets the specified gap. A negative `contains_disc` alone also admits a post cutting across the outline. Check component overhangs, local tool radius, drill access and stack height separately.

Use [perimeter.contains_pad](cam/perimeter.omg) for an individual centred rectangular land on a verified [board profile](core/profile.omg). Supply the required positive clearance in micrometres. This checks half-micrometre bounds against the complete contour including internal windows. Use [raised_land.rectangular](../rendering/packages/README.md#solid-surface-lands) for a solid surface land with whole-footprint and support checks.

For a poured plane crossing an outline notch, set the [plane setback](cam/plot/README.md#plane-setback) independently of the zone clearance. Inspect the plotted cut as well as the authored envelope.

To check an additional fabrication margin, use [`perimeter.inspect_margin(board, gap_um)`](cam/perimeter.omg) on the source layout and the imported artwork. This works for a rectangular outline, windows, notches and explicit routed profiles. Keep the nominal net spacing in the board definition. Choose the gap independently from the fabrication process. Values below the board spacing or the explicit perimeter requirement are invalid. The same feature and index diagnostics apply.

For example, at 200 µm net spacing a 1 mm plated square centred 750 µm from the edge has a 250 µm margin. A 500 µm edge check rejects that land even if connectivity and ordinary spacing pass. Measure the whole land, not just the drill. Inspect lead projection, mask expansion and cutter tolerances separately. A third-party design checker may exempt edge contacts from its copper test. The [profile regression](tests/profile_test.omg) includes a failed plated land, an exact boundary and a routed cut.

For a mechanical bearing on either board face, use [`perimeter.inspect_patch`](cam/perimeter.omg) with a disk and an explicit clearance including registration and mask allowances. Use `inspect_mount` for a ring around one specified nonplated hole. The zero-based drill index must identify a concentric hole smaller than the seat. Both checks include same-face tracks, zones, pads and package boxes, the board edge, plated features and every other drill. A clearance equal to the specified minimum is accepted. The checks do not establish bearing pressure or actual contact.

Before proposing a new mounting hole or slot on an existing layout, use [`rework.inspect`](cam/rework.omg) with a DRC-checked board. Pass the two endpoints of the tool path in a `Trace` and the cutter diameter in `width_um`. Identical endpoints describe a drill. A zero gap reports positive overlap. A positive gap also detects clearance below that value. To count all pads pass zero for `retired_smd`. A footprint ID skips only its surface pads, leaving all routes and through features in the check. A valid report gives the count, first zero-based index and net per category. Via hits include the entire land, even the central drill void. This screen excludes pours, footprint bodies and contour clearance. Check those separately and re-run DRC and CAM readback on the revised board.

Use `perimeter.inspect_patch` to check a circular mounting seat on an external layer. Supply a `Patch` in board micrometres. Increase its radius for registration tolerances and reserve positive clearance for mask expansion and etch or drill variation. Test the candidate against the full contour, through-holes, round and offset slotted via lands, the selected face's tracks, pads, complete pour rectangles and package boxes. The opposite face can carry surface copper. A threshold match passes. A contour violation reports `EDGE`. This geometry screen assumes a board already checked by DRC. Evaluate print, mask thickness, adhesive, finish, mechanical wear and actual force separately.

Both writers use the same ordered micrometre endpoints. KiCad carries the explicit edge allowance in the `Fabrica.EdgeClearanceUm` board property. This property preserves the value on reimport. Set the external project's actual design rules separately. The reader also accepts one ordered CCW polygon with sloped edges and assumes 500 µm if the property is missing. It rejects curved edges and multiple unsupported contours. Match chord error separately to the manufacturing process.

For a nonplated hole belonging to a connector, use `add_mounting_hole` with the connector's nonzero footprint ID. Keep coordinates absolute. The KiCad writer emits the local offset under that footprint, rejecting missing or duplicate owners. Excellon and copper-free gauges keep the same absolute drill locations. Use `add_hole` for independent holes.

KiCad footprints carry three hidden properties when the source provides positive values. `Fabrica.FootprintId` binds the instance to its holes and pads, `Fabrica.PartId` selects the parts catalogue entry and `Fabrica.HeightUm` records the mounting height in micrometres. The reader gives an unnumbered instance an unused local ID. It reports unknown part and height as zero. Require a known height before using these placements in a clearance check. Explicit IDs must be unique across the board. Duplicate metadata, signed or out-of-range numbers and malformed fields fail the read. A copied footprint in an external editor requires a new instance ID.

KiCad zone polygons define fill intent. Refill zones in KiCad and run its DRC before using its CAM exporter. The plotted Gerber readback applies to Fabrica's own output. It does not certify another tool's zone fill or settings.

## Measuring drill locations on an external gauge

Use [read_fit_drills](kicad/kicad.omg) when an independently verified, copper-free gauge has a perimeter the full board reader cannot represent. The supplied width and height must match the extents of the straight edge segments. Check the source separately if arc extrema extend beyond those lines. The reader returns hole centers in the lower-left frame, requires at least one drill and rejects parsed pads, tracks, vias or zones. It zeros both outline dimensions to prevent this measurement scratch from becoming a rectangular fabrication outline. See the [chamfered gauge regression](tests/profile_test.omg).

## Verify a membrane switch

Use an `ELASTOMER_CONTACT` footprint on a single outer layer with an even diameter in micrometres in both dimensions. Place two rectangular surface pads numbered 1 and 2. They must have equal dimensions, opposite offsets along one axis and distinct nets. The [contact checker](cam/membrane.omg) rejects ambiguity, an undersized gap, routes narrowing the split, other exposed copper and all drills inside the working region. It rejects overlapping zones conservatively, before a pour. Run DRC, connectivity and plotted copper checks as well.

Each contact has a circular common opening to keep a raised solder mask ridge out from under the pill. Its diameter is the specified footprint diameter plus twice `MASK_EXPANSION_UM`. This feature intentionally exposes both electrode lands and the ends of their two entry traces. No additional copper comes from the footprint. The mask writer and KiCad emitter both refuse invalid contact windows. The KiCad solder mask bridge attribute applies only to the validated footprint. No paste, printed reference or pick-and-place operation belongs over it. Inspect an external plot as part of a board audit. Assembly release still requires the actual finish, mask tolerances and electrical contact specification.

Use `membrane.electrodes` to retrieve the two lands and `membrane.bridges` to check a specified patch radius on both. This conservative check reduces the usable pill radius by lateral registration and wear, then fits a full circular patch inside each electrode after etching allowance. It also fits the swept conductive disk inside the opening with one mask allowance. Mechanical travel, contact force and lifetime need separate checks.

Run [ProfileTests](tests/profile_test.omg) with `omega build --offline --compare-tests --group ProfileTests::run --psi-work-budget 1200000000 source/pcb/build.omg`.

## Polarised can lands

Use [electrolytic.land](footprints/electrolytic.omg) to derive the two rectangular lands from a package drawing and a required heel margin in micrometres. Place their centres at ±`offset_um` along the polar axis. Orient the longer dimension along that axis. The length may grow towards the centre to support the full round heel, with up to two extra micrometres of inward growth to keep the centre on the integer grid. The outer edge and width stay fixed. Reject a false `ok`, which includes an odd drawing pitch, an unmet toe reach or insufficient room between lands. Check the actual numbered pads with `seat` afterwards. Its `nominal_land` means exact agreement with the original rectangular drawing and can be false after a deliberate extension.

Use [Gerber readback](cam/readback/gerber.omg) `decode_assembly(bytes, layer, paste, image)` for a second inspection of the emitted geometry. Choose an outer board layer and use true for paste or false for mask openings. The reader checks the header and face separately from the copper reader. The same doubled coordinates represent rectangle edges. Account for clear operations before using a flash as evidence. Run `PackagesTests::run` and `ReadbackTests::run` via [the PCB build](build.omg).

## Contact over drilling

Pass the guaranteed rectangular contact patch in board micrometres to [bearing.inspect](footprints/bearing.omg), along with the real board and surface pad. For [gull-wing strips](footprints/gullwing.omg), use `Lead.contact` directly. The patch follows the lower flat between formed sections 6 and 7, including the actual lead width and placement. The inspection clips the patch to the pad and subtracts drilled area. Read `via_index` only if `via_hits` equals one. A centred circular via loses its disk. A fully covered slot loses both end caps and the strip swept along its Euclidean length. A partial hit loses at most the smaller of the cutter area and the clipped bounding box. Summed deductions and clamping at zero give a conservative lower bound even on overlapping hits. The bounds use the recorded drill diameter before any process-specific fill.

Check `valid`, `remaining_mm2`, `via_hits` and `hole_hits` separately. An empty patch after clipping can return a valid zero. A plated hit on a different net invalidates the result. Counts only include cuts into the clipped patch. Use board DRC for copper clearance, including annuli outside the drilled area. A nonzero remaining area alone cannot qualify a via in pad. [CanTests](../rendering/packages/electrolytic_test.omg) covers slots, vias, corners, wrong-net barrels, NPTHs and contact depletion.
