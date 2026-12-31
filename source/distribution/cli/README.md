# Fabrica CLI (`source/distribution/cli/`)

Entry driver [`main.omg`](main.omg) + 2 focused doors:
- [`io/`](io/) — argument parsing, options, source origins, stream/file readers (`options.omg`, `origins.omg`, `io.omg`, `reader.omg`, `stream.omg`).
- [`render/`](render/) — simulation driver, output formatting, RAM dumps, and trace emission (`engine.omg`, `output.omg`, `ram_output.omg`, `trace.omg`).
