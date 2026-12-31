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
