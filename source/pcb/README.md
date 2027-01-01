# PCB & Multi-Board EDA (`source/pcb/`)

Diablo-style package map — `build.omg` + 6 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`core/`](core/) | Board data, package footprints, netlist binding, interconnects, live signal masks | `board.omg`, `domains.omg`, `packages.omg`, `layouts.omg`, `netlist_bind.omg`, `signal_mask.omg`, `interconnect.omg` |
| [`router/`](router/) | Deterministic Manhattan/wavefront auto-router & clearance grid | `router.omg`, `router_clearance.omg`, `router_grid.omg`, `router_strategies.omg` |
| [`kicad/`](kicad/) | KiCad `.kicad_pcb` lexer, parser, and emitter | `kicad.omg`, `kicad_emit.omg`, `kicad_lex.omg`, `kicad_parse.omg`, `kicad_parse_footprint.omg`, `kicad_parse_items.omg` |
| [`cam/`](cam/) | Exact integer DRC, copper connectivity, RS-274X Gerbers, vector silkscreen | `drc.omg`, `connectivity.omg`, `gerber.omg`, `gerber_verify.omg`, `silk_font.omg` |
| [`presets/`](presets/) | Reference multi-board presets | `concert_boards.omg` |
| [`tests/`](tests/) | Pure-Omega Psi + native parity test suite | `board_test.omg`, `connectivity_kicad_test.omg`, `eda_advanced_test.omg`, `netlist_bind_test.omg`, `packages_test.omg`, `concert_boards_test.omg` |

## Unpowered fixtures

Use [`emit_fit_gauge`](kicad/kicad.omg) with a board and a single perimeter loop in integer micrometres. Supply parallel X and Y arrays with the origin at the bottom left. Do not repeat the first point. The writer flips Y for KiCad and emits the mechanical drills with no active nets, traces or pads with copper. It specifies zero copper in the stackup so KiCad's board-only STEP export preserves the finished thickness. Check the profile for self-intersections and drill-to-edge clearance in KiCad, then reopen the STEP solid and measure the stock. Use the original geometry for true arcs when the polygonal approximation is too coarse.
