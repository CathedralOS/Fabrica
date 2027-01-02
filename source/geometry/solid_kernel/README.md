# Solid Modeling Kernel (`source/geometry/solid_kernel/`)

Entry facade [`kernel.omg`](kernel.omg) + 6 focused doors.

| Door | Purpose | Modules |
| --- | --- | --- |
| [`core/`](core/) | Half-edge `Solid` types, manifold topology ops, 2D sketches, face/edge selectors, BVH collider, transforms | `types.omg`, `solid_core.omg`, `sketch2d.omg`, `selectors.omg`, `collider.omg`, `solid_xform.omg` |
| Drafted pocket with a rounded floor | [solid_sweep.recess_stations](ops/solid_sweep.omg) takes a convex mouth in an orthonormal frame. Loft the five returned sketches in order. Reverse the draw to cut the opposite face. Check the finished thickness and radius after cutting. | [Draw reversal and collapsed edges](../tests/solid_kernel/sections_test.omg) |
| Oblique loft station | [solid_sweep.project_station](ops/solid_sweep.omg) projects a profile parallel to its initial normal onto a second rigid frame. Use it for the upper stations of an actuator whose press axis differs from the panel normal. Keep the resulting sketch and frame together. Check the resulting loft for crossings and tool access. | [Tilt and rejection tests](../tests/solid_kernel/sections_test.omg) |
| Loft turning onto a wall | [solid_sweep.loft_turning](ops/solid_sweep.omg) closes the two ends of an ordered run of matching profiles. Use at least two sections of equal size. For a band quad whose two normals meet at 90° or more, it switches diagonals only if the alternate pair meets below 90°. The station coordinates stay fixed. Keep using `loft_sketches` or `loft_loop` for fixed diagonals. Check both halfedge pairing and non-neighbour separation after either construction. | [Folded split plane, corrected seam and mismatched stations](../tests/solid_kernel/turning_test.omg) |
| Tapered post on a slope | [solid_sweep.project_scaled_station](ops/solid_sweep.omg) scales about the initial frame origin by `1 + per_mm × z`, with z measured along its normal. A negative rate widens a post toward a root behind the bearing face. For a regular polygon use the apothem to derive face draft. It rejects edge-on projections and stations beyond the apex without altering the sketch. Pair the projected sketch with its target frame. | [Taper and rejection tests](../tests/solid_kernel/sections_test.omg) |
| Groove following a curved surface | [solid_sweep.groove](ops/solid_sweep.omg) takes a counterclockwise closed path, one height per point along the frame normal, and a width, depth, overrun and draft. Subdivide long edges to capture the surface. Pair the resulting tool and check the finished depth and stock after cutting. | [Raised path and collapsed section](../tests/solid_kernel/sections_test.omg) |
| Formed sheet profile | [bent_channel_profile](ops/solid_mech.omg) takes finished outside dimensions, stock thickness and inside bend radius. Extrude its sketch along the channel axis. | [Area and gauge tests](../tests/solid_kernel/solid_mech_test.omg) |
| Elliptical openings and mating lofts | [sketch_ellipse](core/sketch2d.omg) takes centre, full diameters, start parameter in radians within ±2π and an exact count of 4–512. Invalid input returns an empty sketch. Use multiples of four at zero phase for both extrema. The chord error is bounded by the larger radius times `1 − cos(π/count)`. Match the phase across sections. | [Station and area tests](../tests/solid_kernel/solid_mech_test.omg) |
| Round-ended slot or circular punch | [sketch_stadium_sag](core/sketch2d.omg) for an obround with true semicircular ends and configurable chord error, [extrude_sketch](ops/solid_prims.omg) to turn it into a cutter | [Profile tests](../tests/solid_kernel/solid_mech_test.omg) |
| Slots ending on a circle or ellipse | [sketch_rail_slot](core/sketch2d.omg) takes a shared lower edge, slot centre X, half width, top Y, corner radius and chord error in mm. Place the straight edge of the rail at `y_mm` between `left_mm` and `right_mm`. Each end turns up through a quarter circle of radius `radius_mm`. Give equal X limits for a semicircle. A slot may cross either or both tangencies. | [Tangencies and rejection cases](../tests/solid_kernel/solid_mech_test.omg) |
| Keep a boss below a seat | [Form the throat around a cylindrical obstruction](#leave-a-round-boss-in-a-stepped-opening) and retain a planar upper ledge. | [make_boss_seat](ops/solid_csg_builder.omg) |
| Swept cap and stepped pocket | [stadium_point_48 and make_stepped_stadium_solid](ops/solid_csg_builder.omg) share 48 angular stations across a round neck and an elongated recess. Supply the radius and half the centreline length for each profile. `stadium_point_with_flats` keeps those stations and inserts equal intervals along the two chords. With `n` insertions per side, index `0` through `47 + 2n` cyclically. This lets a cambered actuator surface use a finer mesh along the straight sides without changing the footprint. The radial chord error is `r × (1 − cos(π/48))` | [Section tests](../tests/solid_kernel/sections_test.omg) |
| [`boolean/`](boolean/) | Exact 2-manifold 3D CSG booleans & 2D triangulation | `boolean3.omg`, `boolean_edges.omg`, `boolean_geom.omg`, `boolean_kernels.omg`, `boolean_result.omg`, `exact_tri2d.omg` |
| [`ops/`](ops/) | Primitives, extrude/revolve/sweep, bevel/fillet, hollow shelling, 3D parting split, master solids, mechanical & CSG builders | `solid_prims.omg`, `solid_sweep.omg`, `solid_bevel.omg`, `solid_bevel_math.omg`, `solid_shell.omg`, `solid_parting.omg`, [solid_panel.omg](ops/solid_panel.omg), `solid_master.omg`, `solid_mech.omg`, `solid_csg_builder.omg` |
| [`sections/`](sections/README.md) | Survey interpolation, tangent and crease joins, local offsets and replacement surfaces sharing a wall | [profile.omg](sections/profile.omg), [rim.omg](sections/rim.omg), [bridge.omg](sections/bridge.omg) |
| [`relations/`](relations/README.md) | Connected surface patches, shared seams, endpoint witnesses and dihedral limits | [reach.omg](relations/reach.omg), [tests](../tests/solid_kernel/relations_test.omg) |
| [`export/`](export/) | Crease-aware rendering, binary STL and FCAD v2 triangle parity | [solid_export.omg](export/solid_export.omg), [corner normals](export/corner.omg), [packed_solid.omg](export/packed_solid.omg), [headless compiler guide](../../platform/headless/solid/README.md) |

## Leave a round boss in a stepped opening

Pass the opening and the wider seat to [make_boss_seat](ops/solid_csg_builder.omg) as half widths, half depths and corner radii. Supply the ledge height and full height along the frame normal. Orient the frame so the boss crosses the straight edge at local −Y. In the same plane give the boss centre, keep radius and maximum chord departure in millimetres. Include stock for any wall and the chord departure in that radius.

The axis must lie outside the neck. The circle must cut one straight span, clear both rounded corners and stay short of the opening centreline. The outer corner centres must reach at least as far in X and Y as the inner ones. For a seat that widens across the protected region, only the neck turns around the boss. All ledge vertices share one plane.

The builder uses the smallest even count from 2 to 128 that meets the radial bound. A profile with N arc spans has 49 + N stations per ring. Allow four rings, eight triangles per station minus four, and three halfedges per triangle. Require a valid solid without degenerate triangles and verify the retained material on the finished part. Check hook engagement and travel separately. The [mechanical regression](../tests/solid_kernel/solid_mech_test.omg) includes a tangent, a corner conflict and a tolerance too small to resolve.

## Cut slots to one boundary

Choose an `ArcRail` in the sketch plane. For each opening build the slot
against this same rail, then extrude the returned counterclockwise sketch.
Use the extrusion frame to orient the whole row. The lower fillet centres
follow a parallel curve at the corner radius, so a slot near either end
can have different lengths along its two sides. A rectangular cutter sized
at its centre leaves steps across the row.

For an elliptical return call `sketch_elliptic_rail_slot` with the vertical
semi-axis in mm after the rail. The horizontal semi-axis stays in
`ArcRail.radius_mm`. Equal axes give the circular result. Keep the fillet
radius below the square of the shorter semi-axis divided by the longer
one. This keeps the inward parallel from folding. The solver finds each
centre on that parallel and ends the circular fillet at the ellipse normal.
Subtracting a radius from each semi-axis would move the tangency.

An empty result means the slot cannot be drawn. Require a positive corner
radius smaller than both half width and rail radius, two positive side runs
and room for both fillet centres on the offset rail. The requested arc sag
is halved on the rail. The usual `sketch_arc` sampling limits apply,
including the 128 segment cap. Check the finished cut at the centre and on
both flanks. Check spacing and wall thickness independently.

## Turn a shaft or an annular guide

Use `revolve_sketch` for a circular profile or [turned.form](core/turned.omg)
for transitions between round and polygonal sections. Supply 3 to 512
`Section` values in counterclockwise (radius, height) order without repeating
the first point. Leave every ring off the axis for a bore, or put the first
and last points on the axis to close both ends. Height follows the frame
normal. A polygon takes its **circumradius** and starts with a corner on
the local X axis. Its across-flats dimension for even N is 2R cos(π/N).

Declare sampled stations on a curved meridian with `sample`. Two adjacent
samples describe a chord of the same freeform surface. Use `round` for an
analytic shoulder or taper. This distinction affects normal continuity and
vertex sharing. STL and faceted STEP retain the same physical triangles.

Use `turned.inclined(section, dx, dy)` when a rim meets a sloping surface.
At local (x, y) the ring height is `section.height + dx*x + dy*y`. Its XY
projection and the spindle axis stay fixed. Adjacent sections of equal radius
must keep vertical clearance at every angle. Bands touching an inclined
section are freeform triangles. Check nonlocal spacing on the finished part.

Use [turned.crown](core/turned.omg) for the outside band of a domed cap,
guide or bushing. Supply a circular rim, a smaller and higher inner section
and space for 3–512 stations including the two ends. The generating arc
has its centre on the spindle axis. For radii R, r and rise H, the centre
lies `(R² − r² − H²) / (2H)` below the rim. A negative offset requires a
return past the equator and is rejected. The nominal arc is circular before
any incline. The plane slopes interpolate by fraction of rise, with an
independent check against reversal from the difference in slopes.
A polygonal final station meets the circle at its corners. Its flats and
the last connecting strip need separate inspection. Discard a failed
result and check the complete solid, including the crown and adjoining
walls, for clearances and intersections.

Use `turned.corrugate` to fill a run of sampled rings for a grip or
annular seal. Specify the outer and inner crest radii, axial height at
the axis, quadratic fall per mm of radius squared, groove depth and
period count. The output runs inward on the upper face. Include both
end stations and use an even number of spans per pitch, at least four.
The axial offset from the crest envelope is
`depth × (cos(2π × phase) − 1) / 2`. The half-pitch station reaches full
depth relative to that envelope. A sloping envelope can shift the true
extrema. Discard the output if the call fails.

With N spans per pitch and radial step h, the axial interpolation error
on a meridian is bounded by
`abs(fall) × h² / 4 + depth × π² / (4N²)` from the maximum absolute
second derivative. Angular chord error is separate. Inspect the
finished part across the seam and at the contact surface.

Choose 16 to 128 angular samples divisible by every facet count. Each flat
then has both endpoints and shares vertices with the adjacent rings. The
builder labels curved transitions to polygons as freeform so a cylinder
normal cannot hide a flat. Check the input profile for crossings and the
result with `build_halfedge_pairs` and a separation audit. See the
[axis and mixed-section regressions](../tests/solid_kernel/turned_test.omg).

## Preserve a feature through a Boolean

Use [features.identify](core/features.omg) on each unmarked cutter before batching. The high word holds the product's feature number (1–2047), manufacturing role and an opt-in crease. The low word retains the topology flags. Reuse the feature number across related operations, for example a boss, bore and counterbore, and distinguish them by role. The headless [slot helpers](../../platform/headless/solid/solid_arena.omg) propagate stamping failures.

Use [fsel_feature](core/selectors.omg) for descendants and `inspect` for their area and bounds. Absence fails coverage even on an otherwise valid solid. Coplanar splits can leave zero-area triangles before cleanup, so check `zero_area` on the finished part. Coverage alone says nothing about diameter or function. A crease prevents sharing a shading normal across that boundary. It does not change the shape.

## Form a continuous panel

[solid_panel.form](ops/solid_panel.omg) closes a row-major grid of stations into a solid. At each XZ location supply finite lower and upper Y coordinates in millimetres. Start with columns along +X and rows along +Z, then shape the grid. Each projected triangle must keep positive area in this order. Both skins share one diagonal in each cell. The builder checks both triangles, perimeter intersections and local thickness before pairing edges. These checks do not measure the wall after a subsequent cut.

For C columns and R rows provide exactly C × R stations, 2CR vertices, 4CR − 4 triangles and three halfedges per triangle. Include the edge pairing table required by [solid_core](core/solid_core.omg). Require a successful report and Euler characteristic 2 before using the result. The [parting mask](ops/solid_parting.omg) uses the same connectivity with planar metadata on its boundary.

## Check a cavity before subtraction

[solid_parting.inspect_offset](ops/solid_parting.omg) compares triangle normals in the original and freshly offset solids. Call it directly after `build_offset_cavity_solid`, before any operation that changes triangle order. Require both topology reports and the orientation report to pass. Empty or unequal buffers fail coverage. A face rotated through 90° or more fails even when the output still encloses positive volume. Use `first_failed` to locate the source triangle, then inspect its local radius, wall offset and station spacing.

This linear check has no scratch allocation. It does not establish global nonintersection or wall thickness. Verify those independently against the finished shell.

### Diagnosing ripples around a bend

Compare a flat render with the exported corner normals under identical grazing light. If the flat mesh has a kink, inspect the actual stations and triangle angles. For a highlight that splits only on the smooth mesh, check whether the same topological vertex gets different normals inside one continuous sector.

Both export paths walk adjacent freeform triangles up to a local crease, protected edge, material change or surface boundary. The sum starts at a deterministic edge and weights each face by its angle at the vertex. Varying the radial sampling distance alone must leave the shared normal unchanged. Planes and analytic surfaces retain their own normals. Run [`curved_fan_uses_local_dihedrals`](../tests/solid_kernel/solid_bevel_export_test.omg) in `SolidBevelExportTests::run` for a four-face example with both smooth and split cases.

## Size the edge pairing table

Use [solid_core.pairing_slots](core/solid_core.omg) for the shortest
power-of-two table accepted by `build_halfedge_pairs`. Supply the
triangle count. Return zero means a halfedge would exceed the signed
index range. For H = three times the triangle count, reserve at least
H + floor(H/2) + 4 slots and at least eight in total before rounding up.
A box takes 64 slots, a 284-triangle die takes 2,048, and 65,536
triangles take 524,288.

Direct calls use the largest power-of-two prefix of the supplied
table. The [headless arena](../../platform/headless/solid/solid_arena.omg)
passes only the required prefix, so clearing and tallying scale with
the active mesh. Scratch entries beyond the prefix are unspecified.
A later call can reuse the buffer with a different prefix. A short table,
insufficient vertex, face or halfedge storage, or an out-of-range index
count rejects pairing and invalidates any earlier `paired` flag. See
the [kernel regressions](../tests/solid_kernel/solid_kernel_test.omg).
