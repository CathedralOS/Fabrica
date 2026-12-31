# Desktop & Web Workbench Host (`source/distribution/desktop/`)

Diablo-style package map — `build.omg`, `bundle_html_build.omg` + 5 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`chrome/`](chrome/) | Studio workbench chrome, layout, widgets, panels, fallback font | `chrome.omg`, `chrome_core.omg`, `chrome_widgets.omg`, `panel.omg`, `font_fallback.omg` |
| [`views/`](views/) | Interactive 2D PCB, cart-bus, fit, and trace inspector views | `pcb_view.omg`, `pcb_view_layers.omg`, `cart_bus_view.omg`, `fit_view.omg`, `trace_view.omg` |
| [`host/`](host/) | Reusable studio camera/uniform & workbench host state | `studio_host.omg`, `workbench_host.omg` |
| [`web/`](web/) | Single-file HTML bundler + canonical WebGPU/WebGL2 bridge (`scene3d_mesh_gpu.js`, `wasm.html.in`) | `bundle_html_cli.omg`, `bundle_html_lib.omg`, `scene3d_mesh_gpu.js`, `wasm.html.in` |
| [`tests/`](tests/) | Workbench layout & host tests | `desktop_test.omg`, `workbench_host_test.omg` |
