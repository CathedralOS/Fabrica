# Geometry

Start with the output you need. The [build plan](build.omg) lists the matching [tests](tests/).

- **Profiles and meshes** — [sketch](sketch.omg), [tessellation](tessellate.omg) and [mesh data](mesh.omg).
- **Solid shapes** — [loft](loft.omg) is the public entry point. Follow [core](loft_core.omg) for mesh emission or [cutouts](loft_cutouts.omg) for openings.
- **Assemblies** — [enclosure mates](enclosure_mates.omg), [fasteners](fasteners_cad.omg) and [cable routing](cable_harness.omg).
- **Checks** — [fits](fits.omg), [printability](dfm_print.omg) and [reference comparison](ref_diff.omg).

## Adding a loft shape

Pick the closest family in [loft/](loft/) and expose the operation through [loft.omg](loft.omg). Keep callers on that public path.

| Family | Examples |
| --- | --- |
| [Boxes](loft/boxes.omg) | Chamfers and fillets |
| [Controls](loft/controls.omg) | Buttons, wheels and triggers |
| [Extrusion](loft/extrusion.omg) | Polygon profiles and end caps |
| [Hardware](loft/hardware.omg) | Cylinders, bosses, hinges and screws |
| [Housing](loft/housing.omg) | Bezels, shrouds and bumpers |
| [Spring](loft/spring.omg) | Helical sweeps |

Reuse [domains.omg](domains.omg) for shared numeric bounds. Keep cursor and buffer checks tied to the actual slices. Exercise new shapes through the [loft tests](tests/loft_test.omg).
