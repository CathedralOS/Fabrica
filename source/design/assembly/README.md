# Mechanical assembly

[Design map](../README.md) · [Evidence model](../qualification/README.md) · [Tests](../tests/qualification/mechanical_mates_test.omg)

| Question | Entry point |
| --- | --- |
| Where does a part sit in the assembly tree? | [Assembly graph](assembly.omg) |
| How far can two features be displaced, tipped or separated? | [Datum frames and mates](mates.omg) |
| Can a fastener enter and bear on a complete ring? | [Counterbore](#counterbore) · [Blind pilot](#blind-pilot) · [tests](../tests/qualification/rocking_test.omg) |
| Does a screw engage without bottoming? | [Axial stack](fastener.omg) |
| Does a shaft or swept plate edge clear the finished surface? | [Triangle clipping](bore.omg) |
| Do two extruded profiles clear each other with registration error? | [Profile prisms](#profile-prisms) · [regressions](../tests/qualification/profile_prism_test.omg) |
| What happens between the travel stops? | [Continuous motion checks](sweeps.omg) |
| At what height does a lid first hit a fixed rectangular part? | [Closure clearance](#closure-clearance) · [regressions](../tests/qualification/rocking_test.omg) |
| Does an entire rectangular volume contain material or air? | [Prism occupancy](#prism-occupancy) · [tests](../tests/qualification/rocking_test.omg) |
| Does a wire clear the finished solid along its entire run? | [Cable clearance](#cable-clearance) · [tests](../tests/qualification/rocking_test.omg) |
| Will a rectangular part slide into an angled pocket? | [Insertion probe](#rectangular-insertion) · [regressions](../tests/qualification/rocking_test.omg) |
| Does a contact face cover a pad through its stroke? | [Pad travel at both endpoints](#pad-travel-at-both-endpoints) · [tests](../tests/qualification/rocking_test.omg) |
| Can a hinge tolerate shaft play outside the bearing? | [Journal sweep](#journal-sweep) · [tests](../tests/qualification/rocking_test.omg) |
| How close can a rocking or hinged part come to a housing? | [Continuous surface bound](rocking.omg) · [tests](../tests/qualification/rocking_test.omg) |
| Can a spindle tilt in any direction inside its bearing? | [Conical motion](sweeps.omg) · [tests](../tests/qualification/rocking_test.omg) |
| Which contacts close a circuit? | [Switch constraints](constraints.omg), [sockets](socket.omg) |
| Do foil, formed feet and substrate meet at every measured site? | [Material layers](#material-layers) · [tests](../tests/light_leak_lint_test.omg) |
| Are components supported by the top of the board? | [Seating](seating.omg) · [scene adapter](../lint/realism_lint.omg) · [regressions](../tests/realism_lint_test.omg) |
| What defines the reference envelope? | [Reference features](reference_spec.omg) |

## Material layers

Use [seating.layer](seating.omg) once per material in a stack. Supply the resolved assembly's opaque vertex and index buffers with live counts, the part matrices, the owner ID and the required material bits. Provide a positive scale from mesh units to mm. Sites are registered world X and Z in mm. Start below and end above the interval of interest. Each sample casts along +Y. Choose the same sites and independent height targets for mating layers.

Supply scratch space for every selected index and one `Column` per site. Check `valid` before reading the results. Missing stock, short buffers, partial triangles, hidden geometry and overlapping tolerance windows cannot pass. A well-formed layer missed at a site has `valid` true, `passed` false, and a positive `missed` count. Inspect `first_miss` separately from `worst`. Both are zero-based. Only use output columns if the survey is valid.

The lower and upper intersections of each hit column must lie within tolerance of the specified surfaces. Every intersection must be near one of them. The latter check catches a split layer with the correct outer dimensions. Repeated hits at a shared triangle edge are harmless. `peak_mm` covers both tests over hit columns. Use `passed` to require complete coverage. This is a sampled geometric check. It cannot establish continuity between sample points, solder wetting, contact pressure or electrical performance.

## Profile prisms

Call [`profile_prism::clearance`](profile_prism.omg) for solids described by
two filled outlines and height intervals in millimetres. Use a common
orthonormal frame with both extrusions along the same axis. The polygons
may be concave, in either winding, with implicit closing edges. Exclude
holes and repeated closing vertices. A vertical board is a narrow rectangle
in plan with its full height along the assembly axis.

Supply the complete height bands including tolerance. Bound relative
in-plane displacement of **every point** by `drift_mm`. Include placement,
profile and approximation error on both parts. A rigid displacement of
a polygon has an affine displacement vector, so its largest length is
bounded by the maximum at the vertices. Account for any tilt separately.

Check `valid` before reading the result. Input coordinates and drift must
be finite within ±1,000,000 mm, drift nonnegative and both bands of
positive thickness. Reject folded, crossing and repeated edges. Keep
more than 0.000001 mm between nonadjacent edges in one profile.
The distance search covers edge crossings and containment in either
direction. `first` and `second` are a closest pair in plan. `planar_mm`
and `axial_mm` give the two gaps before subtracting drift. `lower_mm`
combines the remaining nonnegative gaps by Euclidean distance with a
0.000001 mm guard per component. Zero means that positive clearance
has not been established. The measure does not report penetration depth.
Use the [sweep tests](sweeps.omg) to check insertion and rotation.

## PCBA seating

`check_pcba_flush_seating` checks opaque triangles in world millimetres. Specify a horizontal board, its part ID, top Y, allowable air gap and inspection height. A wall with vertical span at least 0.35 mm and minimum Y between 0.20 mm below the PCB top and the inspection height above it triggers inspection of the entire connected surface. Faces sharing a complete edge at 1 µm precision belong to one component. A rim above the height band can connect a recess to a seated outer wall. Sharing a point or a part ID does not join two bodies.

The gap is the distance to the upper endpoint of the lowest complete edge. A lone tip touching the plane cannot support a package. Reported floating triangles are the inspected walls belonging to unsupported components. The check fails if there are no candidate walls, if a retained board coordinate exceeds the weld range of −1048.576 to 1048.575 mm or if the graph exceeds 16,384 faces or its edge probe limit.

This tests support against the board plane. Check the actual substrate boundary, pad locations, lead compliance, solder height and joint loads separately. Open seams and nonconforming triangulation can split components.

## Datum and contact conventions

Use stable part and nonzero feature IDs. Assign a right-handed orthonormal frame to each feature. The assembly graph uses integer micrometers. The feature modules use millimeters and radians. Use `from_graph` to place a local datum in a translated graph node, or supply a world-space frame directly. The normal gives the insertion direction or outward bearing normal. Missing parts, reversed axes, malformed frames, same-part rules and swapped feature pairs invalidate the result.

Give each directed feature pair its own rule. A positive gap separates parts. A negative gap means penetration. `SEPARATE` requires a strictly positive design allowance, `TOUCH` permits zero, and `SEATED` also bounds lift across the bearing patch. Only `THREAD` accepts a strictly negative interval. Keep the rules local to the contacting features. An approved seat grants no clearance waiver to the surrounding assembly.

A margin is the remaining distance to the limiting bound after subtracting the worst-case dimensional uncertainty. Reject invalid results before reading any distance. `plane_seat` projects the full patch onto a support plane, bounding its footprint by a disk. `radial_fit` uses the larger of the endpoint eccentricities along a straight stroke. Provide a radius that encloses the moving profile perpendicular to the bore axis. Test the axial stops separately.

## Inspection sequence

1. For a screw stack use the head underside, pilot entrance and blind bottom in order along the insertion axis. The two pilot centers define the measured line. Subtract the unthreaded tip length from useful engagement. Account for screw, head-seat, entrance and blind-depth errors on their respective stacks. Inspect thread bite and the access path independently. These calculations omit material yield, preload and fatigue.
2. Establish a free starting point and a paired solid boundary before using `bore.inspect`. Provide only the active vertices and triangle count. The scanner clips every triangle to the axial band and evaluates the closest point in its projected polygon. Check both `valid` and `found`. The far radius includes the whole clipped face of each hit, so use a band excluding adjacent annular lands when measuring pilot walls. A boundary scan cannot distinguish an entirely enclosed path inside solid stock.
   Use `bore.slot` for a straight edge or a translating cylinder. The probe spans the same normal interval and travels along local +X for the specified length. The scanner compares the whole projected segment against each clipped face, including intersections between clear endpoints. The limiting location on the probe has local coordinates (`travel_mm`, 0, `axial_mm`). The far radius measures the greatest perpendicular distance to the finite segment over all encountered faces. A zero travel length recovers `bore.inspect`. For a polygonal plate, repeat over each edge, including the closing edge. Check inner holes, surface coverage, component bodies and initial occupancy separately.
   To check a continuous circular shoulder, use [bore.annulus](bore.omg) on an oriented, paired, non-self-intersecting solid. Set low and high axial positions and inner and outer radii in the datum frame. Zero inner radius measures a full disk. Give it a finite thickness inside the intended web, or in the required gap. Require `valid && !boundary` and the expected `inside` value. A boundary hit includes tangency within the 0.000001 mm guard. `face` is a witness and `crossings` counts clipped faces reaching the gauge.

   Clipping to the axial slab leaves a convex polygon per face. The radius is continuous over that polygon so its minimum and maximum delimit every radius it reaches. If no boundary intersects the connected gauge, every point shares one material state. Opposed axial rays classify an interior witness by the first oriented hit on each side. Opposing classifications invalidate the result. A gauge certifies only the requested volume. Also check the insertion path, contact planes, fit, tolerance and strength. See [RockingTests](../tests/qualification/rocking_test.omg) for a narrow sector that corner or evenly spaced probes can miss.
   For a straight coaxial sleeve insertion call `bore.engage` with the two finished solids at rest. The sleeve approaches along the positive datum normal. Establish independent axial stops, a free entry and an open bore. Bound the complete overlapping interval from the pilot end to the seated sleeve end. A positive `gap_mm` bounds radial clearance in the specified interval. A zero or negative bound needs investigation. The routine takes the farthest radius of the pilot up to each band end and the closest sleeve radius from each band start to the sleeve end. Every position in the stroke is covered, including transitions within bands. Increase the band count for a tighter bound, up to 1024. Handle tilt and off-axis errors separately.
3. Use `translate` for nonrotating world-aligned boxes. The signed separation is the largest of six affine slab distances. Checking endpoints and all pairwise breakpoints finds its minimum, including impacts between clear endpoints. This is an axis-aligned clearance metric. A collision between bounding boxes still needs confirmation on the parts.
4. Use `rock_above_plane` for conservative clearance of all polyhedral vertices over a cone of orientations. A negative lower bound calls for a tighter sweep. It does not prove penetration. This test covers the specified plane only.

   For a stop bearing on a circular region of that plane, call `sweeps.bearing` with the live vertex slice, exactly three consecutive half-edges per face and a `BearingMotion`. Set `patch_radius` to the clear radius after allowing for lateral registration. The center is the normal projection of the pivot. `lower_mm` bounds separation from the plane, and `outside_mm` bounds separation beyond the patch. Both cover the whole inclination cone and every plunge from zero to the specified limit. Each complete triangle lies within the ball through its farthest vertex about the pivot. Outside the patch that ball cannot reach as low. Compare this limit with the triangle's ordinary tilt bound and use the stronger result.

   At full plunge `seated_upper_mm` bounds the gap from above for every tilt. The proof covers the cone by 17 smaller caps. In each, at least one vertex below pivot height must bound the gap, allowing for all directions in the cap. Check validity first, then test both separation and seating. A positive upper limit allows an unresolved residual gap. Force, wear and compliance need separate evidence. Verify the substrate and all nearby features on the actual board independently.
5. Use `rocking.inspect` for a paired moving solid and a paired fixed solid. Establish initial seating independently. In a shared Y-up frame, apply rotations about X then Z within a disk of radius `angle_rad`, then plunge in −Y. At tilt fraction t the allowed plunge ranges from t × `coupled_mm` through `plunge_mm`. Supply at least one scratch record per moving triangle. The algorithm bounds moving triangles and refines nearby face pairs. At oblique walls it also compares the triangles along their projected X,Z edges and edge normals. `rocking.planar_displacement` bounds the horizontal movement of a point at a given vertical distance from the pivot and a given horizontal radius. This uses the joint tilt disk so the full excursion along X and Z cannot both occur at once. The target controls refinement effort. Compare the resulting lower bound to your clearance limit. Insufficient separation of the bounds means unresolved, even if the reported gap is zero. The witness identifies a moving subtriangle at rest and its fixed neighbor.
6. Report model assumptions, sample counts and missing evidence. A successful sampled check stays unknown under the [metrology verdict rules](../metrology/verdict.omg). Verify actual production tolerances, connector travel and fastener pullout on physical hardware.

Run from the Fabrica root with the pinned Omega toolchain.

```sh
omega build --offline --compare-tests --group MechanicalMatesTests::run --psi-work-budget 900000000 source/design/build.omg
```


## Hinged travel

Use [`rocking.hinge`](rocking.omg) on a pair of final, paired solids for a one-sided rotation. Provide the axis as a unit vector, the pivot in assembly millimetres and a signed angle in radians up to a quarter turn. The function encloses the orbit of each vertex by a linear tangent interval plus a second-order bound from the orbit radius. For nearby pairs also project onto the hinge axis and along and across both sets of edges in the plane normal to that axis. Test each initial face normal. Where the bound remains below target, include the directions along and across each edge in its own triangle plane. These extra projections use the signed hinge motion only. Triangle bisection tightens overlapping boxes. The target distance controls refinement effort.

For a unit hinge axis **u**, pivot **o** and vertex **p**, let **v** = **u** × (**p** − **o**). Along any tested unit direction **n**, the tangent interval reaches from **n** · **p** to **n** · (**p** + θ **v**), including both endpoints in either order. Expand both ends by ½ θ² ‖**v**‖ ‖**n** × **u**‖. The second derivative stays perpendicular to **u** and has magnitude ‖**v**‖, so this covers every intermediate angle. The allowance vanishes for axial motion measurements. Take the hull of the three vertex intervals to cover the whole face. A positive projected gap is another conservative lower bound on physical separation. The box bound, subdivision limits and numerical guard still apply.

A valid positive lower bound applies throughout the indicated rotation. A zero bound calls for further inspection. Check initial seating and containment separately. Include the complete moving geometry and any solids added after cutting the nominal opening. [Regression cases](../tests/qualification/rocking_test.omg) cover the sense of rotation, intermediate contact with both endpoint poses clear, oblique axial and radial gaps, and invalid axes. Two 24 × 2 × 8 mm plates sheared by Y += 0.184 X have 0.32 mm initial vertical clearance. A 0.035 rad swing about Y through X = −10 mm returned a zero bound with only axial and perpendicular projections. Adding face normals raised the bound to 0.025 mm. Including the edge directions in each face plane gives 0.287 mm. Swinging 0.65 rad still drives the bound to zero. The prior box-only hinge sweep failed to certify a 0.07 mm axial gap between two oblique blocks even though the motion preserves that gap.

## Journal sweep

Use [`rocking.journal`](rocking.omg) when a pin running close to its bore masks the clearance needed by the rest of the lever. Pass the same inputs as `hinge` and the moving hub radius in millimetres. Check **both** results.

- `complete` measures every moving triangle against the fixed assembly throughout the stroke. Apply the nominal running clearance here.
- `exterior` repeats the sweep for every triangle extending beyond the hub cylinder. A cylinder is convex, so only triangles with all three vertices inside the guarded radius can be set aside. Keep both original face indices. A missing exterior or invalid radius leaves this result invalid.

A parallel displacement of the pivot and part translates each swept point by the same vector. By the triangle inequality, subtracting the maximum displacement from `exterior.lower_mm` gives a conservative clearance for that load case. Measure the hub radius on the exported part, including tessellation error. Check bore fit and engagement independently. Tilting, flexure and elastic contact require separate models.

## Pad travel at both endpoints

Use [`rocking.pad_travel`](rocking.omg) for a circular gauge facing a moving part.
Express the fixed gauge frame in the part's local coordinates at each stop.
Preserve the gauge's X and Y directions when transforming the frame so the
same rim station is measured twice. The normal points from the gauge into
the moving face. Give the radius in millimetres and 4 to 256 rim samples.

Check `valid` before reading the results. A missing, outward or ambiguous
first crossing invalidates the sample. For a complete disk the station
count is the rim count plus one for the centre. Positive travel means the
surface approaches the gauge. Use the minimum for actuation, the maximum
for overtravel and the least incidence cosine to detect side contact.
For a fixed free height, subtract `rest_near_mm` to estimate the greatest
preload and `held_near_mm` for the greatest compression. Subtract
`held_far_mm` for the least compression at the held stop.
These distances use the same gauge origin as the centre reading.
Calculate travel at matched stations since the nearest point at rest can
correspond to the nearest point at full stroke. Subtracting independently
chosen extrema in that case can understate the travel.
The [tilted face test](../tests/qualification/rocking_test.omg) gives 0.75 mm
at the centre but only 0.375 mm at one edge. This samples two poses.
Check intermediate clearance, pad compression and switch force separately.

## Height of a curved opening

Use [bore.span](bore.omg) with an axial interval and a positive search
radius. Require `valid`, `found` and `measured_span`. Read `first_mm` and
`last_mm` for the exterior bounds of the stock reaching that cylinder.
The search clips individual triangular faces, including slopes whose
vertices all fall outside the cylinder. Bisection stops at a 0.0005 mm
interval or 32 subdivisions. This is a numerical resolution of the mesh
query. Calibrate physical dimensions separately. An internal gap between
the reported bounds is possible.

## Ball joints

Use `sweeps.ball_joint` on paired moving and fixed solids with a fixed
pivot and a unit axis directed toward the head. The motion is every
orientation within a cone of the specified half-angle, including axial
spin. Each moving triangle must fit entirely in a ball, one of two
coaxial half-cylinders, or remain above the housing throughout the tilt.
The tester uses supporting planes for each fixed triangle and checks
the complete face, including its interior. Runtime is linear in the two
triangle counts with constant scratch space.

For a widening upper pin call `sweeps.flared_joint`. Specify the radius
at the pivot plane in `upper_mm` and pass radial growth per axial mm
as the last argument. Check the angle of tilt plus the flare half-angle
is below π/2. The moving profile must fit within the specified radius
at every height. The upper bound on radius is affine in height so
checking the three corners of each triangle suffices. The supporting
normal inclines by both angles and the radial offset projects by the
cosine of the flare angle. A zero slope gives the cylindrical calculation.
Use `upper_face`, `lower_pin_face` and `ball_face` to locate the limiting
fixed triangles in the paired housing. For each pin the centroid direction
and each projected edge normal give candidate planes. Each plane must
support all three vertices together. Keep the strongest bound per face
and then the weakest across faces. A wide face can have a poor centroid
direction even with a straight edge across the axis. The actual first
contact may be elsewhere.

Require `valid` and a positive `lower_mm` large enough for the intended
tolerances. The individual values identify the limiting envelope.
An unused head has a large positive sentinel. A nonpositive bound is
inconclusive. The proof covers surface separation. Independently establish
initial seating, insertion order, retention, material and wear allowances.

## Closure clearance

Use [closure.measure](closure.omg) for a rectangular leading face approaching a fixed, verified shell along its own normal. Give the frame at the seated center of that face, pointing in the direction of approach. Enter positive half sizes along the local X and Y axes in millimetres. Expand both for lateral placement error and move the seat along the normal for axial error. The test starts outside all shell material, so the gauge still catches an obstruction when the final pose lies past it.

Each triangle is projected to the local frame and [clipped](../../geometry/solid_kernel/relations/clip.omg) to the full column. The smallest local Z gives the first contact relative to the seat. The model expands both half sizes and decreases the returned gap by 0.0000001 mm as numerical guards. Require `valid` before interpreting the result. With `found` set, `face` and `point` identify the limiting triangle and world-space contact. Positive `gap_mm` means more travel is possible. A negative result can indicate a transit obstruction even for separated final solids. With no hit, the entire column misses this shell and the gap has no finite reported value.

This checks closure along one axis. Use the insertion probe below for motion oblique to the box and check other bodies, tool access, deformation and insertion order independently.

## Counterbore

Run [fastener.counterbore](fastener.omg) on the final closed solid, including all unions that could refill a cut. Supply a rigid datum with its normal in the insertion direction. Express axial stations from that origin in millimeters. Start outside the body and extend the exit past the last possible obstruction. Use the largest required head or tool radius and shank radius, including allowances.

The head must travel freely to the near side of the specified seat tolerance. The narrower shank must pass all the way through. Beyond the far side of that tolerance an entire annular land must carry the specified backing thickness. Choose its radii within the actual overlap of the head and bearing shoulder. The checks clip against the whole solid. They assume a closed, outward-oriented, non-self-intersecting boundary. Require `passed`. On failure check `valid` and the separate head, shank and land results for boundary faces or unexpected material. This assesses geometric fit. Measure preload, thread engagement and bearing pressure separately.

## Blind pilot

Use [fastener.pilot](fastener.omg) for a straight receiver with a flat end. Point the axis into the hole. Supply an approach position before or at entry, the nominal entry and bottom positions, a positive axial tolerance and the required backing depth in mm. Set the clear radius inside the smallest bore and the inner wall radius outside the largest bore. Choose the outer wall radius to include the required supporting material.

Require `passed` on the paired, closed, outward-oriented solid. The core must be empty from approach to one tolerance short of the end. The full annulus must be solid from one tolerance past entry through the back of the gauge. From one tolerance past the nominal bottom, material must fill the entire disk out to the outer wall radius through the specified backing depth. A boundary touch fails. Inspect `valid` and the individual `path`, `wall` and `end` results. This does not assess a drill cone, lead-in, thread formation or strength.

## Prism occupancy

Use [`sweeps.occupancy`](sweeps.omg) for a required volume in a closed, outward-oriented, non-self-intersecting solid. The inputs match [rectangular insertion](#rectangular-insertion). Supply zero translation to test a fixed region such as a minimum web behind a pocket.

The entire swept volume is connected. Once the full boundary test excludes every triangle, classifying the initial centre classifies the whole region. [Opposed rays](../process/sections.omg) must agree on whether they enter or leave material. The same test is used in [annular inspection](bore.omg).

- Require `inside` for uninterrupted stock or `outside` for uninterrupted void.
- When both are false, inspect `passage`. An obstructing triangle, an invalid input or an ambiguous classification prevents either conclusion. Tangencies count as obstructions.
- [Regression tests](../tests/qualification/rocking_test.omg) cover a stationary web, a translated gauge ending across a boundary, a sweep that leaves and returns to air and invalid dimensions.

## Cable clearance

[Check a connected path of cubic spans](cable.omg) against a closed solid.
Supply scratch for one piece per subdivision of each span. The control hulls
exclude distant faces. The remaining triangle tests include each chord's
deviation from the curve. The initial point must be in air and the lower bound
must exceed the endpoint join tolerance for the whole path to be outside.

Require both `valid` and `outside`. Subtract jacket radius, tolerance and
relative motion from `lower_mm` before testing clearance. This is a lower
bound on centreline distance, capped at `limit_mm`. A zero bound can mean
either interference or insufficient subdivision. Only read the face and
piece indices when `found` is true. A wire wholly buried in material can
have positive distance to every face and still fail the outside test.

## Rectangular insertion

Use [`sweeps.prism`](sweeps.omg) for a rectangular part moving along a straight line with fixed orientation. Place the frame origin at the starting centre. Specify positive half lengths along the frame's X, Y and normal axes and a world-space displacement in millimetres. An insertion can run in any direction relative to the part. Inflate selected half dimensions to test manufacturing allowances.

The check intersects time windows over the three box axes, the face normal and all nine edge cross products for each fixed triangle. It counts touching as obstructed and uses a 0.0000001 mm outward numerical guard. Near-parallel edges can leave conservative candidates. Require `valid` and a free starting pose. If obstructed, inspect the earliest candidate triangle and fraction of travel. A clear path through a paired surface is meaningful only after excluding initial containment. End the path just short of an intentional stop and check the seat separately.

```sh
omega build --offline --compare-tests --group RockingTests::run --psi-work-budget 900000000 source/design/build.omg
```
