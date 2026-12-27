# Physical design and manufacturing

[Projects](../architecture/projects.md) · [Inspection](workbench.md) · [Simulation](simulation.md)

This is the target model. The current digital workbench has a single implicit clock and explicit input pins. It does not yet solve voltages, mechanical contact or thermal behavior.

## First device

The [flashlight sample](../../samples/flashlight/README.md) implements ideal contacts, power loss, a programmable digital controller and linked assembly and schematic views. Its 3D assembly is illustrative. The [fit prototype](../../samples/flashlight/README.md#print-a-fit-prototype) provides a dimensioned barrel and cap with tolerance checks and a 3MF export. Physical measurements, retention, switch access, circuit mounting and electrical validation remain open.

Build a flashlight from two removable AA cells, contacts, a switch, a current-limited LED, a small programmable controller and a printable two-piece housing. Choose real part specifications and an appropriate supply circuit before making quantitative claims.

1. With the switch open, insert cells. Verify polarity, seating and continuity. Inserting a cell is a session event. Moving its holder is a design revision.
2. Close the switch. Resolve the supply, establish power-good, release reset and start the device clock according to the selected component models.
3. Firmware toggles a pin. Measure current in the LED branch and show the corresponding light. Replacing the firmware changes the pattern without changing the assembly.
4. Remove a cell mid-cycle. Power loss must follow the supply and retention model. Replay the same events headlessly and compare contact state, voltage, reset, pin transitions and light output.
5. X-ray the housing to inspect clearance, export both halves and measure a print against the declared fit. Keep dimensional checks independent of any displayed mesh.

## Geometry and materials

Own the part in a solid geometry library. Keep units, local frames, parameters, dimensional constraints, analytic curves and surfaces, trimmed faces and topology. Preserve construction history where available. Begin with constrained primitives and robust booleans. Extend to sketches, profiles, extrusion, revolution, shells, fillets, chamfers, holes and threads as actual parts require them. Define tolerance and failure behavior for each operation. Report open shells, self-intersections and ambiguous joins with part and source locations.

An assembly references part definitions by instance. Store mounting faces, fasteners, joint limits, contact surfaces, connector orientation and travel independently of camera placement. Reject a negative wall thickness. Report an unresolved fit separately from a measured interference. Evaluate clearances over the specified motion and tolerance range, including battery insertion and button travel. An exploded view changes only the displayed transform.

Materials provide independently sourced properties for appearance, density, electrical conductivity, thermal behavior and manufacturing. A plastic color implies no mechanical strength. Record conditions, units, valid ranges and unknowns. Unsupported quantities stay unavailable. Distinguish idealized and measured behavior in results.

## Coupling physical models

A terminal has a physical location and an electrical identity. A wire or routed trace joins terminals through an explicit net. Geometric proximity alone never creates a short. A declared contact can change connectivity as the user closes a switch or inserts a cartridge. Model bounce, wear and contact resistance only when the selected model specifies them.

Start with explicit powered and unpowered states. Extend to cells with discharge curves and internal resistance, passive networks, regulators and threshold crossings. Document the solver, numerical tolerances and validity range. Never present digital power flags as measured volts. A behavioral model and a detailed circuit may share a port contract. Record which one ran, how they were compared and where they differ.

The session owns virtual time. Order external events, contact changes, network settlement, power and clock transitions, digital commits and published observations explicitly. Specify how simultaneous clocks sample pre-edge state. Define synchronization and unknown-state handling before allowing crossings. Bound repeated same-time work and diagnose non-convergence with the participating nets. Use a declared synchronization policy when coupling continuous and discrete time. Keep display refresh and interpreter budgets out of this schedule.

## Manufacturing handoff

Derive each export from one checked revision. Preserve part numbers, quantity, units, orientation, materials, tolerances, board layers and assembly references. Record exporter versions and validate reopened outputs. Manufacturing capability varies by process and supplier.

| Destination | Exchange | What to check |
| --- | --- | --- |
| Desktop printing | 3MF preferred, STL with an explicit unit convention | Closed oriented mesh, chord error, dimensions, minimum walls, printer envelope and fit |
| CAD, machining or tooling | STEP solids and dimensioned drawings | Solid validity, datums, tolerances, draft and tool access appropriate to the process |
| Sheet cutting | DXF or SVG profiles | Scale, closed contours and the selected kerf policy |
| PCB fabrication | Gerber and drills or IPC-2581 | Stackup, netlist agreement, drill alignment, clearances and manufacturer rules |
| Assembly | Bill of materials, pick-and-place and assembly drawings | Part references, approved substitutions, orientation, side and placement origin |

A slicer or CAM tool plans machine-specific operations. Volume production also needs supplier review, tooling, prototype measurements, test fixtures and applicable safety and regulatory work. A successful simulation or export establishes none of those approvals.
