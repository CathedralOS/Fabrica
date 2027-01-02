# Mechanical Assembly Helpers (`source/geometry/mechanics/`)

Select the subsystem for the measurement or part.

| Subsystem | Purpose | Modules |
| --- | --- | --- |
| [`enclosure/`](enclosure/) | Port shrouds, stepped overlap lips, apertures, hinges, [swing keys](enclosure/swing_cap.omg), desk grounding, precision features | `port_shroud.omg`, `overlap_lip.omg`, `aperture.omg`, `hinge.omg`, `desk_ground.omg`, [pitch_support.omg](enclosure/pitch_support.omg), `precision_features.omg`, [leaf_follower.omg](enclosure/leaf_follower.omg) |
| [`fasteners/`](fasteners/) | Process-aware fits, ISO metric bosses/inserts, PCB-driven mates, counterbored screw wells | `fits.omg`, `fit.omg`, `fasteners_cad.omg`, `enclosure_mates.omg`, `screw_well.omg` |
| [`structural/`](structural/) | 3D-print DFM checks, statics, and structural stands | `dfm_print.omg`, `statics.omg`, `structural.omg`, [card_contact.omg](structural/card_contact.omg), [key_dome.omg](structural/key_dome.omg), [torsion_pin.omg](structural/torsion_pin.omg) |
| [Right angle terminal](cables/angle_terminal.omg) | Sketch a single quarter turn in rectangular strip. Supply inside radius, centreline rise and run, tip bevel and maximum sag in mm. Extrude across `width` for constant stock. For a stamped widening on the flat see [terminal webs](#stamp-a-wider-terminal-web). Use [tail_fit](structural/card_contact.omg) to check the far corner against a plated bore. | `angle_terminal.omg` |
| [`cables/`](cables/) | Socket-driven PBD wire harness, C² cubic B-splines, checked G¹ cable paths | `cable_harness.omg`, `cable_spline.omg`, [formed_lead.omg](cables/formed_lead.omg), [route.omg](cables/route.omg) |
| [`motion/`](motion/README.md) | Check [linear clearance](motion/axial_clearance.omg), rack travel and transmissive scale motion | [Rack and pinion](motion/involute.omg), [Code wheel](motion/encoder.omg), [Optical sampling](motion/quadrature.omg) |

## Seat a fastener

Use [screw_well.emit_screw](fasteners/screw_well.omg) for an installation model. Place the origin on the bearing face or supply its signed offset. The selected axis and sign point toward the driver. Specify a positive shank length and root radius to include the core. Set both to zero for the head alone. Measure clearance separately with the major diameter. The mesh has no thread flanks.

The three- and four-arm recesses have tapered walls and a floor at half the head height. The models give nominal tool envelopes. Verify the drive gauge, torque, pilot and thread form against supplier data. Inputs are millimetres, loft vertices are centimetres. The segment count rounds down to a multiple of twice the arm count within the supported range of four stations per arm to 36 total. [Tests](../tests/mold_subd/clamshell_subd_test.omg) check closed edges, the root, bearing and drive floor.

## Check a bonded switch membrane

[key_dome](structural/key_dome.omg) defines an open annular web, a tapered head and a separate conductive insert. Use millimetres and a rigid frame with +Z pointing away from the board. Supply the plating height at the bottom of the initial gap. Call `build` once per material, selecting the insert for the second call. The solids share only the bond face. At 16 sides they cost 160 and 64 triangles. Require both pairing reports to pass.

Use `travel` to check a translating or rocking presser. Supply a nonnegative angle up to π/4, the signed lever towards the selected side and the farthest required contact point from the nominal centre. The limits include sliding along a rigid plane and rotation with the presser. Require a positive open reserve for every inactive contact and a positive closing reserve for every selected one. Check the reported crush against measured force, allowable compression and fatigue life. A positive remaining thickness only excludes bottoming out. Validate the web stability, bonding, electrical resistance and stack tolerances separately. See [FormedLeadTests](../tests/mechanics/formed_lead_test.omg).

## Fit a spring contact to a beveled card

[card_contact.solve](structural/card_contact.omg) accepts a formed strip, an edge card and its current insertion in millimetres. Supply +X away from the card centre, +Y along insertion and +Z across the strip width. Mirror the physical bank by rotating the frame 180° around Y. Run both sides with opposite signed card offsets. The result distinguishes first engagement on laminate, contact on the plated land, an open circuit and invalid inputs. At each insertion the solver considers the breakpoints of both profiles including the two plating steps. It uses one bending mode and rejects crown lift beyond 10% of the span.

Use `section` for the loaded outline or `build` with a right-handed unit frame for a solid strip and verification report. The two faces span 72 vertices and 140 triangles. See [FormedLeadTests](../tests/mechanics/formed_lead_test.omg). The ideal straight cantilever estimate gives equivalent transverse tip force in newtons and root bending stress in MPa. The force along insertion, friction, bend stresses, residual set, yield, plating and wear require separate validation.

For a second force estimate on a flat seated land, call `card_contact.bearing` with its distance from the centre plane, including any shift. The estimate takes the neutral axis between corresponding facets of the actual free section, ends at the start of the clamp and uses the crown as its sole load point. Positive `along_mm` points along insertion. Subtract it from the seated depth to locate the loaded crown on the card. Require a positive `next_clearance_mm` to the other sampled nodes and check that the displaced crown is still on exposed copper. A valid response may be unloaded. Check `engaged` separately.

[Strip compliance](structural/strip_compliance.omg) accepts an arbitrary polyline from the active cross section toward the fixed end. The +X unit force at the contact produces moment `y − y_contact`. Integrating its product with each virtual unit moment over the actual segment length gives the bending displacement, with an additional axial term. This is a linear planar estimate for a prismatic strip. The stress is the maximum combined normal stress over the segments. The calculation omits shear, forming history, local stress concentrations, friction and changes of load direction. It cannot qualify stock or replace the insertion sweep.

Call `card_contact.jog_fit` with the absolute thickness tolerance in mm to screen the cubic between the clamp and tail. Hold the centre of the tail and the clamp skin fixed. Check `valid` and require the signed `inside_mm` to meet the stock's minimum inside radius. The bound subtracts the thickest gauge from the smallest parent radius. A zero throw with no uncertainty has no bend and returns invalid. `chord_mm` bounds the lateral error of the six chords on the sampled skin. Allow `setback_mm` at each tangency for the outer miter to extend onto the straight portion. Check the resulting faceted section, crown, heel and actual tool radii separately. This screen does not assess forming strain.

Use `card_contact.tail_fit` for a rectangular tail passing perpendicularly through a round hole. Supply finished dimensions and centre offsets resolved along the strip width and thickness. A valid result reports signed radial margin at the most distant corner. Require positive clearance after deducting any remaining position error.

For a square edge, use zero bevel with equal tip and body half thickness. For a surface-mounted contact, use `smt_section` or `build_smt`. Specify the inside heel radius and straight foot length with `Toe`. The straight tail ends at the bend tangent. The mating plane is at Y = tail_end + radius + thickness, with the flat starting at X = tail_offset + radius + thickness / 2. Both arcs use eight chords, so mid-chord stock is cos(π/32) times the bend stock. Provide at least 108 vertices, 636 half-edges and 212 triangle slots. Check the heel, solder joint, placement tolerances and land runout separately.

### Check a range of manufactured dimensions

Use [card_screen](structural/card_screen.omg) for a square-ended card in a guided slot. `Design` takes nominal bare core thickness, metal buildup per land, exposed interval from the leading edge, seated crown depth, half slot gap (`rail`) and half width of a single spring opening (`window`). Enter all lengths in millimetres. The jaw bears directly on bare laminate. Include additional layers, bias and angular errors conservatively in the input measurements.

`stops` compares the moving and formed-section estimates at both extremes of transverse play. Check `Limit.valid` before using the values. The preload reserve is expressed in µm at fixed linear stiffness. Check actual marginal pressure and wear separately.

`corners` accepts symmetric half ranges for core, buildup, half slot, free gap, strip width, strip thickness and modulus. It visits all 128 endpoint combinations at both stops and both depth limits. Use a positive `step_mm` and 1–1024 `steps`, ending at a fully released card. Choose enough samples to cover the working stroke. Each sweep requires continuous engagement through `duty_mm`, force at least `min_force_n` there, stress below `max_stress_mpa` throughout and no re-engagement. The crown must stay within the exposed interval after accounting for both depth errors and the first-order deflection along insertion.

This is a sampled engineering screen. Check lateral pad coverage, carrier strength, insertion angle and the actual solid geometry independently. Use measured tolerances and verify material response before ordering a die. See the [fault and closed-form cases](../tests/mechanics/formed_lead_test.omg).

## Form a conductor onto a solder pad

[formed_lead.omg](cables/formed_lead.omg) builds a constant rectangular section from a pin to a flat, centred foot. The land frame uses millimetres, with +X across the pad, +Y in the direction of the toe and +normal up from the copper. Supply the centre of the pin-side end and the initial lateral slope dX/dY in this frame. The horizontal fanout ends tangent to a pair of opposite quarter bends. Both specified radii apply at the centre line.

Call `fits` with actual land dimensions and required margin. It rejects short spans, undercut bends and excessive curvature of the planar offset. Supply a right-handed orthonormal land frame and empty solid storage to `build`. The resulting 27 stations require at least 108 vertices and 212 triangles. Pair the solid and check neighboring conductors, component clearance, process limits and bend allowance separately. The model assumes constant section and ideal bend geometry. See [tests](../tests/mechanics/formed_lead_test.omg).

## Size a captive paddle

Use [captive_cap](enclosure/captive_cap.omg) to drive a rolled rectangular key, through-opening and retaining land from a single dimension set. The frame points inward from the exposed face. Use `opening` as the negative cutter and `bearing` for the stock raised on the inside wall. Loft stations 0–7 with `profile` at the corresponding `depth`. The two stations at the same depth form the retaining shoulder. The corner centres are common and all sections use the same arc count. Reject empty, overflowed or mismatched outlines.

The nominal offsets are radii. Corner chords reduce the gap between matching facets. Check the as-built fit, wall, assembly direction, retention and motion against the finished shell. [CaptiveCapTests](../tests/mechanics/captive_cap_test.omg) exercise the dimension and section contract.

## Set a symmetric assembly on a plane

Use [pitch_support.seat](enclosure/pitch_support.omg) for a rigid assembly that can rotate about X but must retain zero roll. Supply the active prefix of the loft vertices in centimetres, any additional contact vertices in millimetres, and the centre of mass in millimetres. Include every exposed support. Do not infer the mass centre from vertex density.

Each iteration fits a line through the lowest points on opposite sides of the mass centre in Z. It tests that line against the complete vertex set. After convergence the solver uses the final rotation to find the lowest height and contact points. The resulting pose uses the [desk grounding convention](enclosure/desk_ground.omg). It is independent of vertex order and uses constant scratch storage.

Require both `ok` and `stable`. Missing or invalid geometry, no front or rear span, and exhaustion of the iteration budget give an invalid result. Stability requires a triangle of actual contacts enclosing the projected mass centre, including its boundary. The returned witnesses use the unrotated frame. The 0.000001 mm contact tolerance only handles arithmetic error. Check separately for load, compliance and rocking. The solver tests the lateral extremes of the front and rear contacts and can leave more complex footprints unresolved. Use [desk_ground](enclosure/desk_ground.omg) to investigate a pose that also requires roll.

For one point in millimetres, use `apply_bench_rest_pose_mm`. For a batch, call [desk_ground.prepare](enclosure/desk_ground.omg) once on the solved pose. Pass the resulting `BenchTransform` to `point_mm` for positions and `rotate` for directions. These preserve the X then Z order. Only positions receive the vertical offset. Prepare another transform after any pose change.

For final assembly verification use [support_audit](enclosure/support_audit.omg). Call `begin` with the solved pose, the same unplaced mass centre in millimetres, the witness tolerance in millimetres and the minimum allowed reaction fraction. Feed every placed point in millimetres to `observe`, identifying the surfaces that may carry load. Use the frame of the solved plane with no subsequent model translation. Require `passed`. All three distinct support points must be found in the final placement, and every point must remain at or above the plane within tolerance. The smallest barycentric coordinate gives the smallest fraction of vertical weight supported in the assumed three-contact state. This is a rigid, static calculation. It does not simulate pressure, additional load paths or elasticity.

[DeskGroundTests](../tests/mechanics/desk_ground_test.omg) include mixed units, a narrow foot among 1,025 vertices, permutation and an off-centre load.


## Cut a pocket for a pivoting lever

[swing_cap.omg](enclosure/swing_cap.omg) lays a straight or curved bar with semicircular ends on a planar sketch. Specify the pivot and the vector from pivot to first end centre, the tangent direction, centreline arc length, signed bend, half-width and signed angular stroke. Angles use radians. Reflection reverses local X about the pivot, so use `signed_throw` for the resulting motion. Use `station` to place a switch at a distance along the centreline. Local positive normal points left of the tangent before reflection.

1. Generate matching rings with `outline` at stroke 0 and nonnegative radial insets. Feed these to [loft_sketches](../solid_kernel/ops/solid_sweep.omg) in mounting-height order. A zero inset defines the largest profile.
2. Generate `pocket` with the desired radial running gap. [Extrude](../solid_kernel/ops/solid_prims.omg) it through the height of the moving part with independent axial clearance. Both sketch functions clear their output on failure. Check the returned boolean before consuming any points.
3. Check the resulting solids, guides, hard stops and nearby parts. The profile covers only the specified bar. Include any additional features in the fit review.

At each station the centre of a moving section stays within `2(d + s) sin(|throw| / 4)` of its mid-stroke position, where d is the pivot offset magnitude and s is centreline distance. Expanding each disk by that amount plus the running gap encloses every intermediate position. The cutter joins the tangents of these expanding disks and pads the result for chord error on both polygons. This conservative estimate can leave more space near a tip than a tightly fitted stop requires. The operation rejects excessive curvature, bends over 90°, rotations over 0.35 rad and profiles that would fold inward.

For a pad which changes thickness along its length, use `faced_outline`.
`Facing` gives the extra thickness at the root and tip in millimetres.
Positive values add stock along the positive station normal. Negative
values remove it. The contact rail on the opposite side keeps its
centreline offset. The exposed face interpolates the two additions
with cubic easing. Both end caps shift their centre by half the local
addition and increase their radius by the same amount. Place a marking
die with `facing_station` to include both the height and slope change.

Use a separate ring for each bevel inset. The operation offsets along
the local face normal and rejects collapsed end radii and offsets that
cannot be bounded away from a local fold. The uniform `pocket` bounds
only the original bar. A thickened face can exceed its reach while a
narrowed end can leave too little wall beside the opening.

For a matching tool use `faced_pocket` with the same lever and facing
as the part. This keeps the original pivot, length and contact curve.
At mid-stroke the cut uses the exposed face normal and both displaced
end centres. The radius allowance includes travel of the displaced
centres and a chord allowance for the end radii and varying thickness.
These are construction allowances. The tangent-disk proof above covers
the uniform bar only. Check the entire stroke against the final pocket,
including tapers and actuator openings, with
[hinge separation](../../design/assembly/rocking.omg).

[SwingCapTests](../tests/mechanics/swing_cap_test.omg) check straight, reflected and offset levers, impose a gap against the polygon edges at three positions and reject an undersized stationary opening.

## Check radial clearance and available play

Use [journal.assess](fasteners/journal.omg) before checking a hinged
leaf or a sliding guide. Supply two radius ranges in millimetres and
the maximum axis offset at this station. A round surface uses a zero
step. For a polygon, supply an upper bound in radians on the largest
angle between adjacent radial samples around the entire boundary.
For a regular 16-sided pin the step is 2π/16. For an irregular one,
measure the worst step, including the closing edge.

The low radius and half-step cosine bound the inscribed disk. The high
radius bounds the circumscribed disk. The tightest fit uses the bore's
inscribed disk and the whole pin. The maximum travel uses the pin's
inscribed disk and the whole bore. Subtract position error from available
clearance and add it to possible movement. Check `valid` before using
either value. A negative clearance means the proposed tolerances permit
interference. A valid report alone makes no assertion of fit.

For two bearings in series, compare each clearance against its running
requirement and add their maximum travels when bounding adjacent parts.
Do not count a shared axis error twice. The bounds assume a centred
circular profile or ordered angular samples connected by chords. Check
axis tilt along the length, neighbouring solids, spring load and motion
separately. [Journal tests](../tests/mechanics/journal_test.omg) include
an example where a nominal circular gap becomes interference at the flats.

## Follow a translating cam with a flat hinged leaf

Use [leaf_follower.solve](enclosure/leaf_follower.omg) to find the smallest rotation from the closed stop that clears a translating cam under a restoring torque. Distances are in millimetres. In the hinge section +X points towards the free end at rest. +Y follows the cam's insertion axis. Positive rotation moves +X towards +Y. Supply the distance from pivot to free edge, half the leaf thickness and the hub radius.

Trace the contacting side from above the pivot towards the leading edge, with both coordinates nondecreasing. Pass 2 to 64 distinct consecutive points and a signed translation along Y. The first point must stay at or above pivot height and beyond the hub but within the closed span. Cover all surfaces capable of driving the leaf. A finite blank that can escape past the pivot or a profile that can hook the follower needs a different contact model.

Require `valid`. A driven result includes the angle in radians, translated contact point, zero-based segment and distance along the leaf face. A closed, undriven leaf returns zero angle. Each straight segment is clipped to the circle swept by the leading tip corner before solving for face contact. This finds a sidewall supporting the tip even if both segment endpoints are out of reach. See [SwingCapTests](../tests/mechanics/swing_cap_test.omg). Check the actual cam profile, stops, hub, lateral play, torsion, friction and adjacent solids separately.

For a uniform circular torsion bar, use [torsion_pin.twist](structural/torsion_pin.omg) at total rotation including preload. Supply diameter, free span between two fixed ends and the shorter of the two concentric bond lengths in millimetres. Use shear modulus in MPa. The result gives signed applied torque in N·mm, maximum shaft shear and mean bond shear, both in MPa. The linear elastic estimate assumes pure twist. Check yield, adhesive edge stresses, working temperature, creep and fatigue separately. [Tests](../tests/mechanics/swing_cap_test.omg) cover reversal and invalid geometry.

## Check a routed cable

For a wire leaving one board and entering a perpendicular board, call [route.elbow](cables/route.omg) at the two insulation ends. Supply the unit tangents in the direction of travel. The final rise sets the radius of a quarter turn. Forward reach must exceed the rise and lateral shift must fit within their sum. The first cubic steers up to 90° to meet the bend. Check both cubics with `measure` and test the stripped ends separately. See [the offset and mirrored cases](../tests/mechanics/cable_harness_test.omg).

Use [route.omg](cables/route.omg) when a cable follows specified guides, a coil or a laid-out service loop. Supply cubic spans in millimetres. `join` takes unit tangent directions along the route and handle lengths. Each pair of adjoining spans must meet at the same point with the same directed tangent. Use `point` and `direction` to sample the same curve for a section sweep.

1. Call `measure` with a positive subdivision count and caller-owned scratch for one `Piece` per subdivision per span, up to 65,536. Require a valid report. Each piece stores the subcurve including both Bézier handles, its bounding box and cumulative upper lengths. A degenerate tangent or a nonpositive speed bound rejects the path.
2. Require the whole interval from `short_mm` to `long_mm` to fall within the desired length range. Chords bound the arc below and control polygons bound it above. Require `bend_mm` to exceed the minimum allowable centreline bend radius. The curvature bound uses speed squared divided by acceleration norm for the radius. The smallest projection of the three velocity controls onto the chord bounds speed below. The two acceleration controls bound acceleration above. `tightest` identifies the limiting piece.
3. Pass the same report and unchanged pieces to `clear_of` once per obstacle box. Include required clearance in the supplied jacket radius. The check compares boxes around the entire control hull, including regions between station points. Tangency to the supplied allowance fails.
4. Call `spaced` with the jacket diameter plus the desired gap between runs. It requires a larger bend bound. Pieces separated by less than one radian of possible turn, counting the entire intervening arc and both pieces, are treated as local neighbours. Every remaining pair needs a separating plane between the control hulls with at least the requested separation. On failure inspect the `first` and `second` indices. This pairwise screen has quadratic worst-case cost.

For individual finished faces, pass the three triangle vertices and each measured piece’s `curve` to `face_gap`. For separate cables, check every opposing piece with `pair_gap`. The lower bounds in millimetres are capped by the positive search distance. Compare them with the full jacket radius, or both radii for two cables, plus the tolerance budget. Both bounds include `chord_error`, computed from the endpoint accelerations. Tighten loose bounds by increasing subdivisions. A zero result means the requested clearance is unproven. These surface queries need an independent starting point outside the material and every blocking surface. They exclude neither winding inside a closed part nor self-contact along one cable.

After qualification, `frames` evaluates the exact endpoint tangents and transports the section orientation by double reflection. The stride must divide the number of measured pieces. Set `reverse` to orient the first frame from the far socket. Check the returned station count before calling [sweep_frames](../solid_kernel/ops/solid_sweep.omg) with one closed profile or [emit_frames](../../rendering/parts/tube_sweep.omg) with a circular jacket. Neither operation relaxes the path. A coarse stride may shortcut the curve. Verify the final faceted solid separately.

A failed clearance or radius check can mean the bounds are too coarse. Increase subdivisions before changing geometry. Bounds use ordinary floating point, so retain a numerical margin. This is a geometric screen for a stationary open path. It does not simulate gravity, strain, friction, a moving harness or the assembly sequence.

Run `omega build --offline --compare-tests --group RoutedCableTests::run --psi-work-budget 200000000 source/geometry/build.omg` at the repository root to exercise the [route checks](../tests/mechanics/cable_harness_test.omg).

## Stamp a wider terminal web

Use [`angle_terminal.stamp`](cables/angle_terminal.omg) to flare
a single flat section between a formed bend and a mating tip. Supply
an orthonormal right-handed frame at the centre of the tail, +Y along
the rise, −X along the run. `Web.start` and `finish` bound the full
width, with an additional `ramp` on each end. `positive` and `negative`
are distances from the centreline along either sign of the frame
normal, so the blank can grow on just one edge.

Check `fits` first. The entire widening must be on straight stock.
The stamp reuses the bend and bevel specified by `outline` and fails
if your sag would need more than 24 sections including the shoulders.
Provide room for 96 vertices, 188 triangles and 96 surfaces. Check the
return value, pair the resulting solid and test formed clearances.
Flat blank dimensions, bend allowance and tooling remain process inputs.
See the [volume and invalid geometry tests](../tests/mechanics/formed_lead_test.omg).
