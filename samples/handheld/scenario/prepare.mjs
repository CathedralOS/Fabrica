// Resolve board indices from the same compiler's checked origin map.
// Stage the ROM in the verifier so a saved guest needs no file service.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import origins from '../../../source/distribution/inspector/origins.js';

const [root, image] = process.argv.slice(2);
const { signals } = origins.readSignalOrigins(readFileSync(join(root, 'board.fso')));
function index(name) {
  const id = signals.findIndex((s) => s.name === name);
  if (id < 0) throw new Error('Missing handheld signal ' + name);
  return id;
}
const rom = readFileSync(image);
if (rom.length !== 256) throw new Error('Expected a 256-byte Cpu8 cartridge');
writeFileSync(join(root, 'verify', 'bindings.omg'), `public const BUTTON: u64 = ${index('button')};
public const PC: u64 = ${index('cpu.pc')};
public const OPCODE: u64 = ${index('opcode')};
public const OPERAND: u64 = ${index('operand')};
public const CARTRIDGE: [u8; 256] = [${Array.from(rom, (b) => b + 'u8').join(', ')}];
`);
