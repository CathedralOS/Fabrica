OMEGA ?= omega
VERILATOR ?= verilator
ifdef OMEGA_LIBRARY_ROOT
export OMEGA_LIBRARY_ROOT
endif
HOST_OS := $(shell uname -s)
HOST_ARCH := $(shell uname -m)
ifeq ($(HOST_OS),Darwin)
  ifeq ($(HOST_ARCH),arm64)
    HOST_TARGET ?= macos_arm64
  else
    HOST_TARGET ?= macos_x86_64
  endif
else
  ifeq ($(HOST_ARCH),aarch64)
    HOST_TARGET ?= linux_arm64
  else ifeq ($(HOST_ARCH),arm64)
    HOST_TARGET ?= linux_arm64
  else
    HOST_TARGET ?= linux_x86_64
  endif
endif
FABRICA = build/omega-program
SAMPLE = samples/cartridge_boot
DRIVES = --edges 30 --rom $(SAMPLE)/program.rom \
    --set 0 controls_reset 1 --set 1 controls_reset 0 \
    --set 0 controls_enable 1 --set 6 controls_button 1 --panel lcd_pixels 4 2
RAM_DRIVES = --edges 8 --set 0 bus_read 3 --set 0 bus_write 3 --set 0 bus_data 165 \
    --set 0 bus_enable 1 --set 1 bus_enable 0 --set 2 bus_bank 1 --set 2 bus_data 90 \
    --set 2 bus_enable 1 --set 3 bus_enable 0 --set 4 bus_bank 0 --panel display_pixels 4 2
TIMER_DRIVES = --edges 26 --set 0 left_enable 1 --set 3 right_enable 1 \
    --set 8 ack 1 --set 9 ack 0 --set 11 left_enable 0 --set 14 left_enable 1 \
    --set 16 right_reset 1 --set 17 right_reset 0 --set 18 ack 1 --set 20 ack 0
STOPWATCH_DRIVES = --edges 30 --set 0 start 1 --set 1 start 0 --set 7 pause 1 --set 8 pause 0 \
    --set 11 start 1 --set 12 start 0 --set 27 reset 1 --set 28 reset 0 --panel display_pixels 3 5
HANDHELD = samples/handheld
HANDHELD_DRIVES = --edges 536 --rom $(HANDHELD)/program.rom --set 232 button 1 --set 244 button 0 \
    --framebuffer screen 16 16
ANIMATION = samples/animation
ANIMATION_DRIVES = --edges 1024 --rom $(ANIMATION)/frames.rom --framebuffer screen 64 32
SCROLLING = samples/scrolling
TILES = samples/tiles
INTERRUPTS = samples/interrupts
THUMB = samples/thumb
THUMB_LCD = --raster screen.color screen.dot screen.line sample 240 160
THUMB_DRIVES = --rom $(THUMB)/program.rom $(THUMB_LCD)
SCOPE_DRIVES = --rom $(THUMB)/scope.rom $(THUMB_LCD)
ROAD_DRIVES = --rom $(THUMB)/road.rom $(THUMB_LCD)
KEYPAD_DRIVES = --rom $(THUMB)/keypad.rom $(THUMB_LCD)
TRAIN_DRIVES = --rom $(THUMB)/train.rom $(THUMB_LCD)
TRAIN_EVENTS = --set 478014 action 1 --set 478014 right 1 --set 522841 stall 1 --set 522847 stall 0
WATERFALL_DRIVES = --rom $(THUMB)/waterfall.rom $(THUMB_LCD)
WATERFALL_EVENTS = --set 410000 action 1 --set 478018 stall 1 --set 478024 stall 0
KEYPAD_EVENTS = --set 245000 action 1 --set 245000 right 1 --set 245000 shoulder_l 1 --set 245000 button_b 1 \
                --set 460000 button_b 0 --set 478016 button_b 1 --set 478035 stall 1 --set 478041 stall 0
BLEND = samples/blend
BLEND_DRIVES = --rom $(VRAM)/lake.rom --raster color lcd.dot lcd.line lcd.pixel 240 160
VRAM = samples/framebuffer
VRAM_DRIVES = --rom $(VRAM)/lake.rom --raster screen.color screen.dot screen.line screen.pixel 240 160
DMA = samples/dma
DMA_DRIVES = --rom $(DMA)/scene.rom --raster color lcd.dot lcd.line lcd.pixel 240 160
LCD = samples/gba_lcd
COLOR_DRIVES = --rom $(LCD)/chart.rom --raster color lcd.dot lcd.line sample 240 160
LCD_DRIVES = --rom $(LCD)/chart.rom --set 0 invert 1 --framebuffer screen 240 160
PAN_DRIVES = --edges 1792 --set 256 right 1 --set 512 action 1 \
    --set 768 down 1 --set 1024 right 0 --set 1280 action 0 --set 1280 down 0 --framebuffer screen 64 32
SCROLLING_DRIVES = --rom $(SCROLLING)/program.rom $(PAN_DRIVES)
IRQ_DRIVES = --rom $(INTERRUPTS)/program.rom $(PAN_DRIVES)
TILE_DRIVES = --rom $(TILES)/program.rom $(PAN_DRIVES)
OVERVIEW_DRIVES = --rom $(TILES)/program.rom --edges 8192 --set 4095 action 1 --framebuffer screen 256 256
SPRITES = samples/sprites
SPRITES_DRIVES = --edges 1536 --rom $(SPRITES)/program.rom --set 256 right 1 --set 768 right 0 \
    --framebuffer screen 64 32
LIFE = samples/life
LIFE_DRIVES = --edges 96 --set 32 pause 1 --set 48 pause 0 --set 76 reset 1 --set 77 reset 0 \
    --framebuffer screen 16 16
PACKAGES = geometry design manufacturing electrical pcb rendering distribution/desktop platform/headless circuit compiler/source-to-circuit simulation platform/session platform/trace platform/projects platform/inspection \
    compiler/circuit-to-omega compiler/circuit-to-rtl compiler/circuit-to-wasm

.PHONY: all format check-format cartridges demo test test-viewer compare-omega compare-rtl counter-preview test-counter scenario-host test-host
all:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build build.omg

OMEGA_SOURCES = build.omg source samples

format:
	"$(OMEGA)" source format $(OMEGA_SOURCES)

check-format:
	"$(OMEGA)" source format --check $(OMEGA_SOURCES)

COUNTER = samples/counter
SCENARIO = $(COUNTER)/scenario
COUNTER_OUT = build/counter
BUTTON = $(HANDHELD)/scenario
BUTTON_OUT = build/handheld-scenario

.PHONY: scenario-components counter-interface handheld-interface counter-component handheld-component
scenario-components: counter-component handheld-component

# A local package's identity includes its location. Stage each interface once
# for the independent supplier, the verifier and the browser adapter.
counter-interface:
	mkdir -p $(COUNTER_OUT)/interface
	cp $(COUNTER)/interface/*.omg $(COUNTER_OUT)/interface/

handheld-interface:
	mkdir -p $(BUTTON_OUT)/interface
	cp $(HANDHELD)/interface/*.omg $(BUTTON_OUT)/interface/

counter-component: counter-interface
	mkdir -p $(COUNTER_OUT)/component
	cp $(SCENARIO)/scenario.omg $(COUNTER_OUT)/component/
	cp $(SCENARIO)/component_build.omg $(COUNTER_OUT)/component/build.omg
	"$(OMEGA)" --target $(HOST_TARGET) --emit-psi $(COUNTER_OUT)/component.psi $(COUNTER_OUT)/component/build.omg

handheld-component: handheld-interface
	mkdir -p $(BUTTON_OUT)/component
	cp $(HANDHELD)/addresses.omg $(BUTTON)/button.omg $(BUTTON_OUT)/component/
	cp $(BUTTON)/component_build.omg $(BUTTON_OUT)/component/build.omg
	"$(OMEGA)" --target $(HOST_TARGET) --emit-psi $(BUTTON_OUT)/component.psi $(BUTTON_OUT)/component/build.omg

# Stage the generated source beside each independent Omega build root.
counter-preview: all counter-interface
	mkdir -p $(COUNTER_OUT)/verify $(COUNTER_OUT)/probe $(COUNTER_OUT)/scenario
	cp $(SCENARIO)/probe_build.omg $(COUNTER_OUT)/probe/build.omg
	cp $(SCENARIO)/scenario_build.omg $(COUNTER_OUT)/scenario/build.omg
	cp $(SCENARIO)/verify_build.omg $(COUNTER_OUT)/verify/build.omg
	cp $(SCENARIO)/probe.omg $(COUNTER_OUT)/probe/
	cp $(SCENARIO)/scenario.omg $(SCENARIO)/browser.omg $(COUNTER_OUT)/scenario/
	cp $(SCENARIO)/scenario.omg $(SCENARIO)/verify.omg $(COUNTER_OUT)/verify/
	$(FABRICA) omega $(COUNTER)/counter.fab > $(COUNTER_OUT)/probe/counter.omg
	cp $(COUNTER_OUT)/probe/counter.omg $(COUNTER_OUT)/verify/
	$(FABRICA) wasm $(COUNTER)/counter.fab > $(COUNTER_OUT)/direct.wasm
	"$(OMEGA)" build --target wasm32_freestanding --build-dir $(COUNTER_OUT)/probe/out $(COUNTER_OUT)/probe/build.omg
	"$(OMEGA)" build --target wasm32_freestanding --build-dir $(COUNTER_OUT)/scenario/out $(COUNTER_OUT)/scenario/build.omg
	node $(COUNTER)/publish.mjs $(COUNTER_OUT) > build/counter.html

test-counter: counter-preview counter-component
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(COUNTER_OUT)/verify/out $(COUNTER_OUT)/verify/build.omg
	$(COUNTER_OUT)/verify/out/omega-program
	"$(OMEGA)" run $(COUNTER_OUT)/verify/build.omg
	"$(OMEGA)" --emit-psi $(COUNTER_OUT)/verify/check.psi $(COUNTER_OUT)/verify/build.omg
	"$(OMEGA)" run $(COUNTER_OUT)/verify/check.psi
	node tests/counter.mjs $(FABRICA) $(COUNTER_OUT)
	node tests/counter-binding.mjs "$(OMEGA)" $(COUNTER_OUT)

.PHONY: handheld-scenario test-handheld-scenario

handheld-scenario: all handheld-interface
	mkdir -p $(BUTTON_OUT)/browser $(BUTTON_OUT)/verify
	cp $(HANDHELD)/addresses.omg $(BUTTON)/button.omg $(BUTTON)/control.omg $(BUTTON_OUT)/browser/
	cp $(BUTTON)/browser_build.omg $(BUTTON_OUT)/browser/build.omg
	$(FABRICA) origins $(HANDHELD)/board.fab > $(BUTTON_OUT)/board.fso
	$(FABRICA) wasm $(HANDHELD)/board.fab > $(BUTTON_OUT)/direct.wasm
	"$(OMEGA)" build --target wasm32_freestanding --build-dir $(BUTTON_OUT)/browser/out $(BUTTON_OUT)/browser/build.omg
	node $(BUTTON)/publish.mjs $(FABRICA) $(BUTTON_OUT) $(HANDHELD)/board.fab $(HANDHELD)/program.rom

test-handheld-scenario: handheld-scenario handheld-component
	cp $(HANDHELD)/addresses.omg $(BUTTON)/button.omg $(BUTTON)/control.omg $(BUTTON)/verify.omg $(BUTTON_OUT)/verify/
	cp $(BUTTON)/verify_build.omg $(BUTTON_OUT)/verify/build.omg
	$(FABRICA) omega $(HANDHELD)/board.fab > $(BUTTON_OUT)/verify/handheld.omg
	node $(BUTTON)/prepare.mjs $(BUTTON_OUT) $(HANDHELD)/program.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(BUTTON_OUT)/verify/out $(BUTTON_OUT)/verify/build.omg
	$(BUTTON_OUT)/verify/out/omega-program
	"$(OMEGA)" run $(BUTTON_OUT)/verify/build.omg
	"$(OMEGA)" --emit-psi $(BUTTON_OUT)/verify/check.psi $(BUTTON_OUT)/verify/build.omg
	"$(OMEGA)" run $(BUTTON_OUT)/verify/check.psi
	node tests/handheld-scenario.mjs "$(OMEGA)" $(FABRICA) $(BUTTON_OUT)

FLASHLIGHT = samples/flashlight
FLASHLIGHT_OUT = build/flashlight

FLASHLIGHT_VIEW = $(addprefix $(FLASHLIGHT)/,housing.omg device_v2.omg physical_scene.omg workbench.omg)
.PHONY: flashlight-desktop flashlight-wasm test-flashlight-view flashlight-print flashlight-physical-test

flashlight-desktop: FLASHLIGHT_ENTRY = desktop
flashlight-desktop: FLASHLIGHT_HOST = $(FLASHLIGHT)/firmware_file.omg
test-flashlight-view: FLASHLIGHT_ENTRY = view_check
flashlight-wasm: FLASHLIGHT_ENTRY = wasm
flashlight-desktop test-flashlight-view flashlight-wasm: all
	mkdir -p $(FLASHLIGHT_OUT)/$@
	$(FABRICA) omega $(FLASHLIGHT)/controller.fab > $(FLASHLIGHT_OUT)/$@/controller.omg
	cp $(FLASHLIGHT_VIEW) $(FLASHLIGHT_OUT)/$@/
	cp $(FLASHLIGHT)/$(FLASHLIGHT_ENTRY).omg $(FLASHLIGHT_HOST) $(FLASHLIGHT_OUT)/$@/
	cp $(FLASHLIGHT)/$(FLASHLIGHT_ENTRY)_build.omg $(FLASHLIGHT_OUT)/$@/build.omg
	"$(OMEGA)" build --target $(if $(filter flashlight-wasm,$@),wasm32_freestanding,$(HOST_TARGET)) --build-dir $(FLASHLIGHT_OUT)/$@/out $(FLASHLIGHT_OUT)/$@/build.omg
	$(if $(filter-out flashlight-wasm,$@),rm -f build/$@ && cp $(FLASHLIGHT_OUT)/$@/out/omega-program build/$@)
	$(if $(filter test-flashlight-view,$@),build/$@)

flashlight-print:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(FLASHLIGHT_OUT)/print $(FLASHLIGHT)/print_build.omg
	mkdir -p $(FLASHLIGHT_OUT)/gerber
	$(FLASHLIGHT_OUT)/print/omega-program 400 build/flashlight.3mf --gerber-dir $(FLASHLIGHT_OUT)/gerber

flashlight-physical-test: all
	mkdir -p $(FLASHLIGHT_OUT)/physical_test
	$(FABRICA) omega $(FLASHLIGHT)/controller.fab > $(FLASHLIGHT_OUT)/physical_test/controller.omg
	cp $(FLASHLIGHT)/housing.omg $(FLASHLIGHT)/device_v2.omg $(FLASHLIGHT)/physical_scene.omg $(FLASHLIGHT)/physical_test.omg $(FLASHLIGHT_OUT)/physical_test/
	cp $(FLASHLIGHT)/physical_test_build.omg $(FLASHLIGHT_OUT)/physical_test/build.omg
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(FLASHLIGHT_OUT)/physical_test/out $(FLASHLIGHT_OUT)/physical_test/build.omg
	$(FLASHLIGHT_OUT)/physical_test/out/omega-program

.PHONY: flashlight-preview flashlight-html flashlight-catalog flashlight-replay test-catalog-psi test-flashlight

flashlight-catalog:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(FLASHLIGHT_OUT)/catalog $(FLASHLIGHT)/catalog/build.omg
	$(FLASHLIGHT_OUT)/catalog/omega-program > $(FLASHLIGHT_OUT)/components.fic

test-catalog-psi: flashlight-catalog
	@test -n "$$OMEGA_HOST_PACKAGE_LOCK" && test -n "$$OMEGA_HOST_PACKAGE_LOCK_BLAKE3" || { echo "Set the reviewed Omega host lock and digest for the console provider." >&2; exit 1; }
	"$(OMEGA)" --emit-psi $(FLASHLIGHT_OUT)/catalog.psi --target $(HOST_TARGET) $(FLASHLIGHT)/catalog/build.omg
	"$(OMEGA)" run $(FLASHLIGHT_OUT)/catalog.psi > $(FLASHLIGHT_OUT)/saved.fic
	cmp $(FLASHLIGHT_OUT)/components.fic $(FLASHLIGHT_OUT)/saved.fic

flashlight-preview: flashlight-wasm
	base64 < $(FLASHLIGHT_OUT)/flashlight-wasm/out/workbench.wasm > $(FLASHLIGHT_OUT)/workbench.base64
	sed '/^<script id="module"/r $(FLASHLIGHT_OUT)/workbench.base64' source/distribution/desktop/web/wasm.html.in > build/flashlight.html

flashlight-html: flashlight-preview

flashlight-replay: all
	mkdir -p $(FLASHLIGHT_OUT)/replay
	$(FABRICA) omega $(FLASHLIGHT)/controller.fab > $(FLASHLIGHT_OUT)/replay/controller.omg
	cp $(FLASHLIGHT)/device.omg $(FLASHLIGHT)/replay.omg $(FLASHLIGHT)/replay_main.omg $(FLASHLIGHT_OUT)/replay/
	cp $(FLASHLIGHT)/replay_build.omg $(FLASHLIGHT_OUT)/replay/build.omg
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(FLASHLIGHT_OUT)/replay/out $(FLASHLIGHT_OUT)/replay/build.omg

test-flashlight: flashlight-preview flashlight-catalog flashlight-print flashlight-replay flashlight-physical-test test-flashlight-view
	"$(OMEGA)" run $(FLASHLIGHT)/catalog/build.omg > $(FLASHLIGHT_OUT)/interpreted.fic
	cmp $(FLASHLIGHT_OUT)/components.fic $(FLASHLIGHT_OUT)/interpreted.fic
	node tests/catalog.cjs $(FLASHLIGHT_OUT)/components.fic
	mkdir -p $(FLASHLIGHT_OUT)/verify
	$(FABRICA) omega $(FLASHLIGHT)/controller.fab > $(FLASHLIGHT_OUT)/verify/controller.omg
	cp $(FLASHLIGHT)/device.omg $(FLASHLIGHT)/housing.omg $(FLASHLIGHT)/replay.omg $(FLASHLIGHT)/verify.omg $(FLASHLIGHT_OUT)/verify/
	cp $(FLASHLIGHT)/verify_build.omg $(FLASHLIGHT_OUT)/verify/build.omg
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(FLASHLIGHT_OUT)/verify/out $(FLASHLIGHT_OUT)/verify/build.omg
	$(FLASHLIGHT_OUT)/verify/out/omega-program
	"$(OMEGA)" run $(FLASHLIGHT_OUT)/verify/build.omg
	"$(OMEGA)" --emit-psi $(FLASHLIGHT_OUT)/verify/check.psi $(FLASHLIGHT_OUT)/verify/build.omg
	"$(OMEGA)" run $(FLASHLIGHT_OUT)/verify/check.psi
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(FLASHLIGHT_OUT)/verify_print $(FLASHLIGHT)/verify_print_build.omg
	$(FLASHLIGHT_OUT)/verify_print/omega-program build/flashlight.3mf $(FLASHLIGHT_OUT)/gerber 400

CONCERT_PIANO = samples/concert_piano
CONCERT_PIANO_OUT = build/concert_piano

.PHONY: concert-piano-desktop concert-piano-wasm concert-piano-html concert-piano-export test-concert-piano

concert-piano-desktop:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(CONCERT_PIANO_OUT)/desktop $(CONCERT_PIANO)/desktop_build.omg
	rm -f build/concert-piano-desktop && cp $(CONCERT_PIANO_OUT)/desktop/omega-program build/concert-piano-desktop

concert-piano-wasm:
	"$(OMEGA)" build --target wasm32_freestanding --build-dir $(CONCERT_PIANO_OUT)/wasm $(CONCERT_PIANO)/wasm_build.omg

concert-piano-html: concert-piano-wasm
	base64 < $(CONCERT_PIANO_OUT)/wasm/concert_piano_workbench.wasm > $(CONCERT_PIANO_OUT)/concert_piano_workbench.base64
	sed '/^<script id="module"/r $(CONCERT_PIANO_OUT)/concert_piano_workbench.base64' source/distribution/desktop/web/wasm.html.in > build/concert-piano.html

concert-piano-export:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(CONCERT_PIANO_OUT)/export $(CONCERT_PIANO)/export_build.omg
	$(CONCERT_PIANO_OUT)/export/omega-program build/concert_piano_mfg

test-concert-piano: concert-piano-export
	"$(OMEGA)" build --compare-tests --target $(HOST_TARGET) --build-dir $(CONCERT_PIANO_OUT)/model_test $(CONCERT_PIANO)/build.omg
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir $(CONCERT_PIANO_OUT)/view_check $(CONCERT_PIANO)/view_check_build.omg
	$(CONCERT_PIANO_OUT)/view_check/omega-program

.PHONY: test-gpu fabrica-headless test-headless fabrica-mcp test-mcp fabrica-bundle-html test-bundle-html

fabrica-bundle-html:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/bundle_html_cli source/distribution/desktop/bundle_html_build.omg
	rm -f build/fabrica-bundle-html && cp build/bundle_html_cli/fabrica_bundle_html build/fabrica-bundle-html

.PHONY: test-mesh-bridge
test-mesh-bridge:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/mesh_bridge source/distribution/desktop/tests/transport/build.omg
	build/mesh_bridge/fabrica_bridge_test

test-bundle-html: fabrica-bundle-html test-mesh-bridge
	mkdir -p build/bundle_html_test
	printf '\000asm\001\000\000\000' > build/bundle_html_test/synthetic.wasm
	build/fabrica-bundle-html source/distribution/desktop/web/wasm.html.in build/bundle_html_test/synthetic.wasm build/test_bundle.html "Fabrica Test Workbench"
	grep -Fq '<title>Fabrica Test Workbench</title>' build/test_bundle.html
	grep -Fq 'AGFzbQEAAAA=' build/test_bundle.html

test-gpu:
	mkdir -p build/gpu_test
	cp source/rendering/gpu/gpu_test.omg build/gpu_test/
	cp source/rendering/gpu/gpu_test_build.omg build/gpu_test/build.omg
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/gpu_test/out build/gpu_test/build.omg
	MTL_DEBUG_LAYER=1 build/gpu_test/out/omega-program

fabrica-headless:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/headless_cli source/platform/headless/studio_build.omg
	rm -f build/fabrica-headless && cp build/headless_cli/omega-program build/fabrica-headless

test-headless: fabrica-headless
	mkdir -p build/headless_out
	build/fabrica-headless inspect flashlight > build/headless_out/flashlight.json
	build/fabrica-headless inspect handheld > build/headless_out/handheld.json
	build/fabrica-headless render flashlight build/headless_out/flashlight.png
	build/fabrica-headless render handheld build/headless_out/handheld.png
	build/fabrica-headless kicad flashlight build/headless_out/flashlight.kicad_pcb
	build/fabrica-headless kicad handheld build/headless_out/handheld.kicad_pcb
	build/fabrica-headless kicad cartridge build/headless_out/cartridge.kicad_pcb
	build/fabrica-headless kicad-check build/headless_out/flashlight.kicad_pcb > build/headless_out/flashlight_kicad_check.json
	build/fabrica-headless kicad-check build/headless_out/handheld.kicad_pcb > build/headless_out/handheld_kicad_check.json
	build/fabrica-headless kicad-check build/headless_out/cartridge.kicad_pcb > build/headless_out/cartridge_kicad_check.json
	build/fabrica-headless kicad-render build/headless_out/flashlight.kicad_pcb build/headless_out/flashlight_pcb.png
	build/fabrica-headless kicad-render build/headless_out/handheld.kicad_pcb build/headless_out/handheld_pcb.png
	build/fabrica-headless kicad-render build/headless_out/cartridge.kicad_pcb build/headless_out/cartridge_pcb.png
	build/fabrica-headless fab-pack flashlight build/headless_out/flashlight_gerbers.zip
	build/fabrica-headless fab-pack handheld build/headless_out/handheld_gerbers.zip
	build/fabrica-headless fab-pack cartridge build/headless_out/cartridge_gerbers.zip
	build/fabrica-headless fab-pack ags_sp build/headless_out/ags_sp_gerbers.zip
	build/fabrica-headless dfm-check flashlight > build/headless_out/flashlight_dfm.json
	build/fabrica-headless dfm-check handheld > build/headless_out/handheld_dfm.json
	build/fabrica-headless dfm-check ags_sp > build/headless_out/ags_sp_dfm.json
	build/fabrica-headless auto-route ags_sp build/headless_out/ags_sp_routed.kicad_pcb > build/headless_out/ags_sp_autoroute.json
	build/fabrica-headless interconnect-check > build/headless_out/interconnect_check.json
	build/fabrica-headless stl flashlight build/headless_out/flashlight.stl
	build/fabrica-headless stl handheld build/headless_out/handheld.stl
	build/fabrica-headless obj flashlight build/headless_out/flashlight.obj
	build/fabrica-headless obj handheld build/headless_out/handheld.obj
	build/fabrica-headless pcb-tex flashlight build/headless_out/flashlight_pcb_tex.png
	build/fabrica-headless pcb-tex handheld build/headless_out/handheld_pcb_tex.png
	build/fabrica-headless pcb-tex cartridge build/headless_out/cartridge_pcb_tex.png
	build/fabrica-headless pcb-tex ags_sp build/headless_out/ags_sp_pcb_tex.png
	printf 'process("fdm")\nbase = box(60, 40, 4) | fillet(1.5)\nboss1 = boss(M3, heatset, h=8, ribs=4) | at(-20, -12, 4)\nboss2 = boss(M3, heatset, h=8, ribs=4) | at(20, 12, 4)\n' > build/headless_out/bracket.fpart
	build/fabrica-headless lint flashlight > build/headless_out/flashlight_lint.txt
	build/fabrica-headless lint handheld > build/headless_out/handheld_lint.txt
	build/fabrica-headless lint concert_piano > build/headless_out/concert_piano_lint.txt
	build/fabrica-headless lint build/headless_out/bracket.fpart > build/headless_out/bracket_lint.txt
	build/fabrica-headless draw flashlight build/headless_out/flashlight.svg
	build/fabrica-headless draw handheld build/headless_out/handheld.svg
	build/fabrica-headless draw concert_piano build/headless_out/concert_piano.svg
	build/fabrica-headless draw build/headless_out/bracket.fpart build/headless_out/bracket.svg
	build/fabrica-headless step flashlight build/headless_out/flashlight.step
	build/fabrica-headless step concert_piano build/headless_out/concert_piano.step
	build/fabrica-headless step build/headless_out/bracket.fpart build/headless_out/bracket.step
	build/fabrica-headless coupon fdm build/headless_out/fdm_coupon.3mf
	build/fabrica-headless coupon sla build/headless_out/sla_coupon.3mf
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/verify_outputs source/platform/headless/verify_outputs_build.omg
	build/verify_outputs/omega-program build/headless_out

fabrica-mcp:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/mcp_server source/platform/headless/mcp_build.omg
	rm -f build/fabrica-mcp && cp build/mcp_server/omega-program build/fabrica-mcp

test-mcp: fabrica-mcp
	mkdir -p build/mcp_out
	printf '%s\n' \
	  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"make-test","version":"1.0"}}}' \
	  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
	  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
	  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"eval","arguments":{"code":"process(\"fdm\")\nbase = box(60, 40, 4) | fillet(1.5)\nboss1 = boss(M3, heatset, h=8, ribs=4) | at(-20, -12, 4)\nboss2 = boss(M3, heatset, h=8, ribs=4) | at(20, 12, 4)\n"}}}' \
	  '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"eval","arguments":{"code":"cube(10)\n"}}}' \
	  '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"inspect","arguments":{}}}' \
	  '{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"render","arguments":{"out":"build/mcp_out/part.svg","part":"base","section_z_mm":2.0}}}' \
	  '{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"export","arguments":{"out":"build/mcp_out/part.step","format":"step","part":"base"}}}' \
	  '{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"export","arguments":{"out":"build/mcp_out/coupon.3mf","format":"coupon","part":"fdm"}}}' \
	  | build/fabrica-mcp > build/mcp_out/responses.jsonl
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/verify_outputs source/platform/headless/verify_outputs_build.omg
	build/verify_outputs/omega-program --mcp build/mcp_out

scenario-host:
	OMEGA="$(OMEGA)" OMEGA_REPO="$(OMEGA_REPO)" sh source/platform/scenario-host/build.sh

test-host: test-counter test-handheld-scenario test-flashlight scenario-host
	OMEGA="$(OMEGA)" sh source/platform/scenario-host/check/run.sh

cartridges:
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/cartridges $(HANDHELD)/build.omg
	build/cartridges/omega-program < $(HANDHELD)/heart.txt > build/heart.rom
	build/cartridges/omega-program < $(HANDHELD)/rocket.txt > build/rocket.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/animation $(ANIMATION)/build.omg
	build/animation/omega-program > build/frames.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/scrolling $(SCROLLING)/build.omg
	build/scrolling/omega-program > build/scrolling.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/sprites $(SPRITES)/build.omg
	build/sprites/omega-program > build/sprites.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/tiles $(TILES)/build.omg
	build/tiles/omega-program > build/tiles.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/interrupts $(INTERRUPTS)/build.omg
	build/interrupts/omega-program > build/interrupts.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/chart $(LCD)/build.omg
	build/chart/omega-program > build/chart.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/scene $(DMA)/build.omg
	build/scene/omega-program > build/scene.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/lake $(VRAM)/build.omg
	build/lake/omega-program > build/lake.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/thumb $(THUMB)/build.omg
	build/thumb/omega-program > build/thumb.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/scope $(THUMB)/scope_build.omg
	build/scope/omega-program > build/scope.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/road $(THUMB)/road_build.omg
	build/road/omega-program > build/road.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/keypad $(THUMB)/keypad_build.omg
	build/keypad/omega-program > build/keypad.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/train $(THUMB)/train_build.omg
	build/train/omega-program > build/train.rom
	"$(OMEGA)" build --target $(HOST_TARGET) --build-dir build/waterfall $(THUMB)/waterfall_build.omg
	build/waterfall/omega-program > build/waterfall.rom

demo: all
	$(FABRICA) trace samples/lockstep/board.fab --edges 40 --panel counters 16 2 --set 5 stall 1 --set 8 stall 0 --set 15 inject 1 --set 16 inject 0 --set 20 reset 1 --set 21 reset 0 --viewer source/distribution/viewer/index.html > build/lockstep.html
	$(FABRICA) trace $(SAMPLE)/board.fab $(DRIVES) --viewer source/distribution/viewer/index.html > build/cartridge_boot.html
	$(FABRICA) trace samples/ram/board.fab $(RAM_DRIVES) --viewer source/distribution/viewer/index.html > build/ram.html
	$(FABRICA) trace samples/dual_timer/board.fab $(TIMER_DRIVES) --viewer source/distribution/viewer/index.html > build/dual_timer.html
	$(FABRICA) trace samples/stopwatch/board.fab $(STOPWATCH_DRIVES) --viewer source/distribution/viewer/index.html > build/stopwatch.html
	$(FABRICA) trace $(HANDHELD)/board.fab $(HANDHELD_DRIVES) --viewer source/distribution/viewer/index.html > build/handheld.html
	$(FABRICA) trace $(ANIMATION)/board.fab $(ANIMATION_DRIVES) --viewer source/distribution/viewer/index.html > build/animation.html
	$(FABRICA) trace $(LIFE)/board.fab $(LIFE_DRIVES) --viewer source/distribution/viewer/index.html > build/life.html
	$(FABRICA) trace $(SCROLLING)/board.fab $(SCROLLING_DRIVES) --viewer source/distribution/viewer/index.html > build/scrolling.html
	$(FABRICA) trace $(SPRITES)/board.fab $(SPRITES_DRIVES) --viewer source/distribution/viewer/index.html > build/sprites.html
	$(FABRICA) trace $(TILES)/board.fab $(TILE_DRIVES) --viewer source/distribution/viewer/index.html > build/tiles.html
	$(FABRICA) trace $(TILES)/overview.fab $(OVERVIEW_DRIVES) --viewer source/distribution/viewer/index.html > build/tiles_overview.html
	$(FABRICA) trace $(INTERRUPTS)/board.fab $(IRQ_DRIVES) --viewer source/distribution/viewer/index.html > build/interrupts.html
	$(FABRICA) trace $(INTERRUPTS)/board.fab --edges 68000 --rom $(INTERRUPTS)/program.rom --framebuffer screen 64 32 --set 256 right 1 --until scan.active_x after eq 255 --last 128 --after 256 > build/late_scroll.ftrace
	$(FABRICA) trace $(LCD)/board.fab $(LCD_DRIVES) --edges 282128 --from 279664 --playback source/distribution/viewer/index.html > build/gba_lcd.html
	$(FABRICA) trace $(LCD)/board.fab $(LCD_DRIVES) --edges 1232 --viewer source/distribution/viewer/index.html > build/gba_lcd_live.html
	$(FABRICA) trace $(LCD)/color.fab $(COLOR_DRIVES) --edges 1232 --viewer source/distribution/viewer/index.html > build/color.html
	$(FABRICA) trace $(LCD)/color.fab $(COLOR_DRIVES) --from 280896 --edges 284592 --playback source/distribution/viewer/index.html > build/color_frame.html
	$(FABRICA) trace $(DMA)/board.fab $(DMA_DRIVES) --edges 1233 --viewer source/distribution/viewer/index.html > build/dma.html
	$(FABRICA) trace $(DMA)/board.fab $(DMA_DRIVES) --set 280896 night 1 --from 280897 --edges 282129 --playback source/distribution/viewer/index.html > build/dma_frame.html
	$(FABRICA) trace $(VRAM)/board.fab $(VRAM_DRIVES) --edges 1232 --viewer source/distribution/viewer/index.html > build/framebuffer.html
	$(FABRICA) trace $(VRAM)/board.fab $(VRAM_DRIVES) --set 197120 dusk 1 --from 280896 --edges 282128 --playback source/distribution/viewer/index.html > build/framebuffer_frame.html
	$(FABRICA) trace $(BLEND)/board.fab $(BLEND_DRIVES) --edges 1232 --viewer source/distribution/viewer/index.html > build/blend.html
	$(FABRICA) trace $(BLEND)/board.fab $(BLEND_DRIVES) --set 280895 right 1 --from 280896 --edges 282128 --playback source/distribution/viewer/index.html > build/blend_frame.html
	$(FABRICA) trace $(THUMB)/board.fab $(THUMB_DRIVES) --edges 256 --viewer source/distribution/viewer/index.html > build/thumb.html
	$(FABRICA) trace $(THUMB)/board.fab $(THUMB_DRIVES) --set 478018 action 1 --set 478018 right 1 --set 478050 action 0 --set 478050 right 0 --set 478115 stall 1 --set 478118 stall 0 --from 478000 --edges 478512 --playback source/distribution/viewer/index.html > build/thumb_key.html
	$(FABRICA) trace $(THUMB)/board.fab $(SCOPE_DRIVES) --edges 128 --viewer source/distribution/viewer/index.html > build/scope.html
	$(FABRICA) trace $(THUMB)/board.fab $(SCOPE_DRIVES) --from 478016 --edges 478112 --playback source/distribution/viewer/index.html > build/scope_frame.html
	$(FABRICA) trace $(THUMB)/board.fab $(ROAD_DRIVES) --edges 128 --viewer source/distribution/viewer/index.html > build/road.html
	$(FABRICA) trace $(THUMB)/board.fab $(ROAD_DRIVES) --from 478008 --edges 478080 --set 478014 right 1 --set 478014 action 1 --playback source/distribution/viewer/index.html > build/road_frame.html
	@echo "Open build/road.html to run the scanline demo or build/road_frame.html to follow the VBlank request."
	$(FABRICA) trace $(THUMB)/board.fab $(KEYPAD_DRIVES) --edges 128 --viewer source/distribution/viewer/index.html > build/keypad.html
	$(FABRICA) trace $(THUMB)/board.fab $(KEYPAD_DRIVES) --from 478008 --edges 478080 $(KEYPAD_EVENTS) --playback source/distribution/viewer/index.html > build/keypad_frame.html
	@echo "Open build/keypad.html to test the buttons or build/keypad_frame.html to inspect the A+B interrupt."
	$(FABRICA) trace $(THUMB)/board.fab $(TRAIN_DRIVES) --edges 96 --viewer source/distribution/viewer/index.html > build/train.html
	$(FABRICA) trace $(THUMB)/board.fab $(TRAIN_DRIVES) --from 522832 --edges 522880 $(TRAIN_EVENTS) --playback source/distribution/viewer/index.html > build/train_frame.html
	@echo "Open build/train.html for the scrolling panorama or build/train_frame.html to inspect DMA3 completion."
	$(FABRICA) trace $(THUMB)/board.fab $(WATERFALL_DRIVES) --edges 96 --viewer source/distribution/viewer/index.html > build/waterfall.html
	$(FABRICA) trace $(THUMB)/board.fab $(WATERFALL_DRIVES) --from 478008 --edges 478080 $(WATERFALL_EVENTS) --playback source/distribution/viewer/index.html > build/waterfall_frame.html
	@echo "Open build/waterfall.html to control the waterfall or build/waterfall_frame.html to inspect VBlank DMA."
	@echo "Open build/scope.html to run the timer cartridge or build/scope_frame.html for the completed plot."
	@echo "Open build/lockstep.html to see two Thumb cores disagree before a write."
	@echo "Open build/blend.html to mix the two lake palettes or build/blend_frame.html to inspect a scanline."
	@echo "Open build/thumb.html to boot the Thumb cartridge or build/thumb_key.html to inspect a key press."
	@echo "Open build/framebuffer.html to draw into color video RAM or build/framebuffer_frame.html for the first line at dusk."
	@echo "Open build/dma.html to run the DMA board or build/dma_frame.html to inspect the first line of the night scene."
	@echo "Open build/color.html for live color or build/color_frame.html to inspect a completed picture."
	@echo "Open build/gba_lcd_live.html and choose Display, Live mode, Fast and Run to draw the test card."
	@echo "Open build/gba_lcd.html to inspect the GBA display timing across two scanlines."
	@echo "Drop build/late_scroll.ftrace into the viewer to inspect the scroll counter wrapping."
	@echo "Open build/interrupts.html, build/tiles.html, build/tiles_overview.html, build/sprites.html, build/scrolling.html, build/life.html, build/animation.html, build/handheld.html, build/cartridge_boot.html, build/ram.html, build/dual_timer.html or build/stopwatch.html in your browser."

test: all cartridges
	cmp $(THUMB)/program.rom build/thumb.rom
	cmp $(THUMB)/scope.rom build/scope.rom
	cmp $(THUMB)/road.rom build/road.rom
	cmp $(THUMB)/keypad.rom build/keypad.rom
	cmp $(THUMB)/train.rom build/train.rom
	cmp $(THUMB)/waterfall.rom build/waterfall.rom
	cmp $(VRAM)/lake.rom build/lake.rom
	cmp $(DMA)/scene.rom build/scene.rom
	cmp $(LCD)/chart.rom build/chart.rom
	cmp $(INTERRUPTS)/program.rom build/interrupts.rom
	cmp $(TILES)/program.rom build/tiles.rom
	cmp $(SPRITES)/program.rom build/sprites.rom
	cmp $(SCROLLING)/program.rom build/scrolling.rom
	cmp $(ANIMATION)/frames.rom build/frames.rom
	cmp $(HANDHELD)/program.rom build/heart.rom
	cmp $(HANDHELD)/rocket.rom build/rocket.rom
	node tests/cartridges.mjs build/cartridges/omega-program
	node tests/cli.mjs $(FABRICA)
	node tests/breakpoints.mjs $(FABRICA)
	node tests/segments.mjs $(FABRICA)
	node tests/windows.mjs $(FABRICA)
	node tests/gba_lcd.mjs $(FABRICA)
	node tests/raster.mjs $(FABRICA)
	node tests/dma_unit.mjs $(FABRICA)
	node tests/dma.mjs $(FABRICA)
	node tests/large_ram.mjs $(FABRICA)
	node tests/framebuffer.mjs $(FABRICA)
	node tests/multiply.mjs $(FABRICA)
	node tests/blend.mjs $(FABRICA)
	node tests/thumb_unit.mjs $(FABRICA)
	node tests/thumb.mjs $(FABRICA)
	node tests/gba_timers.mjs $(FABRICA)
	node tests/gba_irq.mjs $(FABRICA)
	node tests/scope.mjs $(FABRICA)
	node tests/gba_status.mjs $(FABRICA)
	node tests/road.mjs $(FABRICA)
	node tests/gba_keypad.mjs $(FABRICA)
	node tests/keypad.mjs $(FABRICA)
	node tests/gba_dma3.mjs $(FABRICA)
	node tests/thumb_dma.mjs $(FABRICA)
	node tests/train.mjs $(FABRICA)
	node tests/thumb_timed_dma.mjs $(FABRICA)
	node tests/waterfall.mjs $(FABRICA)
	node tests/sprite_unit.mjs $(FABRICA)
	node tests/sprites.mjs $(FABRICA)
	node tests/display_bus.mjs $(FABRICA)
	node tests/wide_bus.mjs $(FABRICA)
	node tests/tiles_unit.mjs $(FABRICA)
	node tests/interrupts_unit.mjs $(FABRICA)
	node tests/cpu_irq.mjs $(FABRICA)
	node tests/interrupts.mjs $(FABRICA)
	node tests/scrolling.mjs $(FABRICA)
	node tests/scrolling.mjs $(FABRICA) tiles
	node tests/scroll.mjs $(FABRICA)
	node tests/life.mjs $(FABRICA)
	node tests/projects.mjs $(FABRICA)
	node tests/origins.cjs $(FABRICA)
	@set -e; for package in $(PACKAGES); do \
	    echo "Testing $$package"; \
	    "$(OMEGA)" build --compare-tests --target $(HOST_TARGET) --build-dir "build/tests/$$package" "source/$$package/build.omg"; \
	done

test-viewer: demo test-counter test-handheld-scenario test-flashlight
	node tests/counter.cjs build/counter.html
	node tests/handheld-scenario.cjs $(BUTTON_OUT)
	FABRICA="$(FABRICA)" node tests/viewer.cjs
	node tests/breakpoints.cjs build/sprites.html $(FABRICA)
	node tests/sprites.cjs build/sprites.html
	node tests/scrolling.cjs build/scrolling.html
	node tests/interrupts.cjs build/interrupts.html
	node tests/tiles.cjs build/tiles.html build/tiles_overview.html
	node tests/live.cjs $(FABRICA) build/handheld.html
	node tests/save.cjs $(FABRICA) build/handheld.html
	node tests/windows.cjs $(FABRICA)
	node tests/gba_lcd.cjs build/gba_lcd.html
	node tests/gba_lcd_live.cjs build/gba_lcd_live.html
	node tests/raster.cjs $(FABRICA) build/color.html build/color_frame.html
	node tests/dma.cjs $(FABRICA) build/dma.html build/dma_frame.html
	node tests/large_ram.cjs $(FABRICA)
	node tests/framebuffer.cjs $(FABRICA) build/framebuffer.html build/framebuffer_frame.html
	node tests/blend.cjs build/blend.html build/blend_frame.html
	node tests/thumb.cjs $(FABRICA) build/thumb.html build/thumb_key.html
	node tests/scope.cjs build/scope.html build/scope_frame.html
	node tests/road.cjs build/road.html build/road_frame.html
	node tests/keypad.cjs build/keypad.html build/keypad_frame.html
	node tests/train.cjs build/train.html build/train_frame.html
	node tests/waterfall.cjs build/waterfall.html build/waterfall_frame.html

compare-omega: all
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh samples/lockstep/board.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 2176 $(BLEND)/board.fab $(VRAM)/lake.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 282128 $(LCD)/board.fab $(LCD)/chart.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 282128 $(LCD)/color.fab $(LCD)/chart.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(INTERRUPTS)/board.fab $(INTERRUPTS)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(TILES)/overview.fab $(TILES)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(TILES)/board.fab $(TILES)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(SPRITES)/board.fab $(SPRITES)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(SCROLLING)/board.fab $(SCROLLING)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(SAMPLE)/board.fab $(SAMPLE)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh samples/ram/board.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh samples/dual_timer/board.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh samples/stopwatch/board.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(HANDHELD)/board.fab $(HANDHELD)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(ANIMATION)/board.fab $(ANIMATION)/frames.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/rtl/two_ports.fab $(ANIMATION)/frames.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/rtl/operators.fab $(HANDHELD)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(LIFE)/board.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 7000 $(DMA)/board.fab $(DMA)/scene.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/rtl/large_ram.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 512 $(VRAM)/board.fab $(VRAM)/lake.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/thumb_unit.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 2176 $(THUMB)/board.fab $(THUMB)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/gba_timers.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/gba_irq.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 280896 $(THUMB)/board.fab $(THUMB)/scope.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/gba_status.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 197136 $(THUMB)/board.fab $(THUMB)/road.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/gba_keypad.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 280896 $(THUMB)/board.fab $(THUMB)/keypad.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/gba_dma3.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 241160 $(THUMB)/board.fab $(THUMB)/train.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh tests/gba_timed_dma3.fab
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh --unforced 478080 $(THUMB)/board.fab $(THUMB)/waterfall.rom

compare-rtl: all
	python3 tests/rtl/compare.py $(FABRICA) --verilator "$(VERILATOR)"
