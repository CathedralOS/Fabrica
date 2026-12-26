# Fabrica

Fabrica is a proposed digital hardware workbench written in [Omega](https://github.com/CathedralOS/Omega). Build a computer from components, insert a cartridge, switch on the power, and watch the panel light up. Pause on a pixel and follow the signals that produced it.

**Project status — design.** This repository describes the architecture and the first machine we intend to build. There is no runnable simulator yet.

## One machine, several views

A board can run headlessly or in a live schematic. Expand the processor to inspect its registers, open a waveform for the cartridge bus, and keep the assembled handheld visible beside them. All three views observe the same running circuit.

Moving the LCD across the canvas changes a drawing. Connecting its enable pin to ground changes the machine. The processor can keep fetching instructions while the panel stays blank.

```mermaid
flowchart LR
    T[Text editor] --> D[Hardware design]
    V[Schematic editor] --> D
    D --> C[Checked circuit]
    C --> R[Reference simulator]
    C --> O[Compiled Omega evaluator]
    C --> H[SystemVerilog export]
    R --> S[Session]
    O --> S
    S --> B[Board and instruments]
    S --> A[Headless checks]
```

The reference simulator comes first. Compiled simulation and export to a synthesizable subset are later goals.

## Design guide

| If you want to understand… | Start with |
| --- | --- |
| How to test the whole system | [Boot from a cartridge and draw to an LCD](samples/cartridge_boot/README.md) |
| Who owns each decision and which imports are legal | [Repository architecture](wiki/architecture/repository_layout.md) |
| How text and drawings become a portable machine | [Circuit language, representations and wire format](wiki/design/circuit.md) |
| What happens on a clock edge | [Simulation and conformance](wiki/design/simulation.md) |
| How the desktop, debugger and CLI share a run | [Sessions and the workbench](wiki/design/workbench.md) |
| Which ideas came from Cathedral, Omega and Squalr-Omega | [Architectural precedents](wiki/architecture/precedents.md) |

## Cartridge boot sample

The sample models a small computer. Its cartridge program writes a pattern to a display and changes it in response to a button. The headless runner and desktop must agree on bus transactions, pixels and timing. A saved circuit must still boot after the authoring project is removed, given the same media.

Longer term, a Game Boy Advance project would exercise bus contention and scanline timing. An N64 project would add multiple clock domains and competing processors. Each machine belongs in a hardware project. The core tools should work unchanged for a board nobody has built before.
