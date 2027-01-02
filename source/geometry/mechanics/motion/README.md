# Measuring motion and clearance

[Mechanical assembly](../README.md) · [Kernel solids](../../solid_kernel/README.md) · [Tests](../../tests/motion/motion_test.omg)

Use millimetres, radians, right-handed local XY sketches and a +Z spindle. These helpers take numerical part dimensions and caller-owned storage. Keep the product, tolerances and travel requirements in the assembly.

| Task | Entry | Result |
| --- | --- | --- |
| Slide stock past a round post | [axial_clearance.sweep](axial_clearance.omg) | Signed gap over the complete stroke, including end faces |
| Size a straight rack and pinion | [involute](involute.omg) | Pitch radius, base, root, tip, theoretical contact ratio and two XY outlines |
| Form an optical scale | [encoder](encoder.omg) | An annular, slotted solid with one axial shaft hole |
| Measure the transmitted beam | [quadrature](quadrature.omg) | Clear rays through a rotating triangle set and signed steps from sampled states |

## Straight extraction beside a post

Use a local frame with the third axis parallel to the post. Centre the stock on the transverse origin. Give both axial intervals in that frame and the post centre as signed transverse offsets. Move the rectangular stock by signed `travel`. Use zero for stationary interference. All lengths must be finite, at most 10¹² mm in magnitude, with positive dimensions and ordered endpoints.

Require `valid` and compare `gap` with the required allowance. A gap of zero means contact. A negative result gives the translation needed to separate the swept volumes. Inspect `axial` and `transverse` independently to see which direction constrains motion. A screw below a guide can have a negative transverse margin and still clear its underside.

The test is exact for a rectangular prism translating along a finite cylinder. For a stepped stack, test each pair of bounding shapes and take the smallest result. A positive gap then gives a conservative lower bound. Inspect the solids when the bounds overlap or the stroke tilts. See the [endpoint, intermediate collision and diagonal examples](../../tests/motion/motion_test.omg).

## Rack and pinion

Check `size(pair).valid` before using the derived dimensions. Give the transverse module, pinion tooth count, pressure angle and total tangential backlash. Both teeth lose half the allowance at the pitch circle. This model uses zero profile shift, addendum of one module and dedendum of 1.25 modules. It rejects undercut, pointed tips, overlapping teeth, unsupported root sizes and insufficient theoretical contact ratio. The straight radial relief between the base and root circles leaves the cutter fillet unspecified.

`pinion` samples the involute from base to tip with the requested number of intervals per flank. A tooth initially points up. `rack` puts teeth below the pitch line at Y = 0. Its back height is measured from that line. Use an even rack tooth count to centre a valley. Extrude along +Z. Place the pinion centre at (0, −radius) relative to the initial rack frame. Moving the rack by +s rotates the pinion by −s/radius after taking up play. The sketches share a 512-point limit. Check success before extruding, then measure contact across the actual tessellated travel.

## Transmission

For `encoder.form`, specify bore, inner and outer window radii and rim as circumradii. The wheel has P periods with angular duty in (0, 1). Each open sector and each opaque sector spans S chords. The first slot bisects +X. Thickness extends equally either side of Z = 0. Reserve 16PS vertices, 32PS + 4P triangles, three half-edges per triangle and one surface. Pair edges and require Euler characteristic −2P. Check chord sag, radial, angular and process tolerances separately.

Use [sight.index](../../solid_kernel/relations/sight.omg) on the exported triangles. Pass that same face slice, leaves, nodes and tree to `quadrature.observe`. The stationary detector rectangle is in the plane of the wheel. Choose reach to put both endpoints outside the axial faces, on opposite sides of Z = 0. The probe applies inverse rotation to five +Z rays through its centre and corners. Reject invalid casts. Zero clear rays means all five are blocked. Five means all five pass. Review mixed samples against the actual detector threshold. This is geometric sampling. Beam spread, diffraction, sensor gain and comparator hysteresis need measurements.

`quadrature.edge` treats A leading B as positive. A valid Gray transition adds one signed count. Sampling either level again gives zero. Reject simultaneous toggles. Choose sample spacing fine enough to detect each edge, since four missed edges can leave both levels unchanged.

## Verification

Run from the Fabrica repository root.

```sh
omega build --offline --compare-tests --group MotionTests::run --psi-work-budget 120000000 source/geometry/build.omg
```
