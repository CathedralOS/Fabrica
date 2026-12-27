import { readFileSync, writeFileSync } from 'node:fs';
import { evaluateHousing } from './housing.js';
import { print3mf } from '../../source/manufacturing/three-mf.js';

const [wasm, output, input = '400'] = process.argv.slice(2);
if (!wasm || !output || !/^\d+$/.test(input) || process.argv.length > 5) {
  throw new Error('Expected flashlight.wasm, output.3mf and an optional integer gap in µm');
}
const module = new WebAssembly.Module(readFileSync(wasm));
const { measure } = new WebAssembly.Instance(module).exports;
const model = evaluateHousing(measure, Number(input));
console.log('Worst-case dimensions in mm');
for (const key of ['cell', 'stack', 'joint', 'wall']) console.log(key, model[key].toFixed(3));
if (!model.ok) {
  console.error('Housing fit failed. Output left unchanged.');
  process.exitCode = 1;
} else {
  writeFileSync(output, print3mf(model.parts));
}
