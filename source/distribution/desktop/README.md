# Desktop & Web Workbench Host (`source/distribution/desktop/`)

Diablo-style package map — `build.omg`, `bundle_html_build.omg` + 5 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`chrome/`](chrome/) | Studio workbench chrome, layout, widgets, panels, fallback font | `chrome.omg`, `chrome_core.omg`, `chrome_widgets.omg`, `panel.omg`, `font_fallback.omg` |
| [`views/`](views/) | Interactive 2D PCB, cart-bus, fit, and trace inspector views | `pcb_view.omg`, `pcb_view_layers.omg`, `cart_bus_view.omg`, `fit_view.omg`, `trace_view.omg` |
| [`host/`](host/) | Reusable studio camera/uniform & workbench host state | `studio_host.omg`, `workbench_host.omg` |
| [`web/`](web/) | Single-file HTML bundler + canonical WebGPU/WebGL2 bridge (`scene3d_mesh_gpu.js`, `wasm.html.in`) | `bundle_html_cli.omg`, `bundle_html_lib.omg`, `scene3d_mesh_gpu.js`, `wasm.html.in` |
| [`tests/`](tests/) | Workbench layout & host tests | `desktop_test.omg`, [board_layers_test.omg](tests/board_layers_test.omg), `workbench_host_test.omg` |

## Inspect a board

The [PCB inspector](views/pcb_view.omg) projects the ordered CAM perimeter. The [layer painter](views/pcb_view_layers.omg) uses the same [pad, annulus and drill envelopes](../../pcb/core/segments.omg) as the rule checker. A slot's copper can be offset from its milling path. Selecting an owned plated barrel identifies the footprint and net, even through its bore. The display keeps routing vias separate from terminal counts. When space permits, the header lists the number of declared nets with only one terminal. A one-terminal net may be intentional or indicate an unfinished circuit. Check the netlist independently of DRC.

The coloured rectangles on the Zones layer indicate requested zone extents. Inspect the exported copper layers for isolation and reliefs. Footprint boxes and reference text are annotations. Contacts come from the board model and are never inferred from package width or a component name. The [layer regression](tests/board_layers_test.omg) checks a polygonal board, a round pin, an offset slotted pad and a mechanical hole. Run `omega build --offline --compare-tests --group BoardLayerTests::run source/distribution/desktop/build.omg` from the repository root.

## Publish a moving vertex range

An optional Wasm producer can export `mesh_vertex_revision(state)`, `mesh_vertex_first(state)` and `mesh_vertex_count(state)` with the standard [40-byte vertex format](../../rendering/mesh/mesh_packet.omg). Keep a fixed contiguous range in vertex units while `mesh_generation` stays constant. Store the complete current vertices, then advance the revision. Replaying a revision after a hidden view must also include earlier changes.

The [shared scene bridge](web/scene3d_mesh_gpu.js) and [standalone HTML template](web/wasm.html.in) apply this contract on WebGPU and WebGL 2. For the standalone template, mark the frame dirty after updating vertices so `paint` requests a draw. A changed revision transfers the current range once without rewriting indices. A missing or invalid range falls back to all vertices. A new topology or device refresh uploads the entire mesh. Producers without the optional revision retain the existing full-mesh behavior.

Run `make test-mesh-bridge` from the repository root. The [native test](tests/transport/check.omg) checks the matching source regions and two calls per file so the standalone template and shared script can ship independently. It also runs under `make test-bundle-html`. This guards decoder drift only. Verify live buffer writes on each backend when changing upload behaviour.
