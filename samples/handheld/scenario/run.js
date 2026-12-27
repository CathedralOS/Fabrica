// Run the two independent modules in isolation. Only the host copies
// observations across the boundary and drives the physical button.
function runButtonScenario(script, circuit, rom, { signals, files }, observe) {
  function load(bytes) {
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length) throw new Error('Unexpected scenario import');
    return new WebAssembly.Instance(module).exports;
  }
  const button = signals.findIndex((s) => s.name === 'button');
  const pc = signals.findIndex((s) => s.name === 'cpu.pc');
  const opcode = signals.findIndex((s) => s.name === 'opcode');
  const operand = signals.findIndex((s) => s.name === 'operand');
  if (Math.min(button, pc, opcode, operand) < 0 || signals.length > 256 || rom.length !== 256)
    throw new Error('Expected the small Cpu8 handheld layout');
  const { react } = load(script);
  const { memory, init, step } = load(circuit);
  const after = new Uint32Array(memory.buffer, 0, signals.length);
  const before = new Uint32Array(memory.buffer, 256 * 4, signals.length);
  new Uint8Array(memory.buffer, 256 * 8, 256).set(rom);
  init();
  const inputs = [];
  let phase = 0;
  for (let edge = 0; edge <= 536; edge++) {
    const next = react(after[pc], after[opcode], after[operand], phase);
    if (next !== phase && next !== phase + 1) {
      const { file, line } = signals[button];
      throw new Error(`${files[file].path}:${line} Rejected button command before edge ${edge} at PC ${after[pc]}`);
    }
    if (next === 3) return { inputs, edges: edge };
    if (edge === 536) break;
    if (phase !== next) {
      const level = Number(next === 1);
      inputs.push([edge, button, level]);
      after[button] = level;
      phase = next;
    }
    step();
    observe?.(edge, before, after);
  }
  throw new Error('Button scenario did not finish within 536 edges');
}

if (typeof module !== 'undefined') module.exports = { runButtonScenario };
