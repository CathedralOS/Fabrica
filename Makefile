OMEGA ?= omega
VERILATOR ?= verilator
FABRICA = build/omega-program
SAMPLE = samples/cartridge_boot
DRIVES = --edges 30 --rom $(SAMPLE)/program.rom \
    --set 0 controls_reset 1 --set 1 controls_reset 0 \
    --set 0 controls_enable 1 --set 6 controls_button 1 --panel lcd_pixels 4 2
RAM_DRIVES = --edges 8 --set 0 bus_read 3 --set 0 bus_write 3 --set 0 bus_data 165 \
    --set 0 bus_enable 1 --set 1 bus_enable 0 --set 2 bus_bank 1 --set 2 bus_data 90 \
    --set 2 bus_enable 1 --set 3 bus_enable 0 --set 4 bus_bank 0 --panel display_pixels 4 2
PACKAGES = circuit compiler/source-to-circuit simulation platform/session platform/trace \
    compiler/circuit-to-omega compiler/circuit-to-rtl compiler/circuit-to-wasm

.PHONY: all demo test compare-omega compare-rtl
all:
	"$(OMEGA)" build --target linux_x86_64 --build-dir build build.omg

demo: all
	$(FABRICA) trace $(SAMPLE)/board.fab $(DRIVES) --viewer source/distribution/viewer/index.html > build/cartridge_boot.html
	$(FABRICA) trace samples/ram/board.fab $(RAM_DRIVES) --viewer source/distribution/viewer/index.html > build/ram.html
	@echo "Open build/cartridge_boot.html or build/ram.html in your browser."

test: all
	node tests/cli.mjs $(FABRICA)
	@set -e; for package in $(PACKAGES); do \
	    echo "Testing $$package"; \
	    "$(OMEGA)" build --compare-tests --target linux_x86_64 --build-dir "build/tests/$$package" "source/$$package/build.omg"; \
	done

compare-omega: all
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh $(SAMPLE)/board.fab $(SAMPLE)/program.rom
	OMEGA="$(OMEGA)" sh source/compiler/circuit-to-omega/check/compare.sh samples/ram/board.fab

compare-rtl: all
	python3 tests/rtl/compare.py $(FABRICA) --verilator "$(VERILATOR)"
