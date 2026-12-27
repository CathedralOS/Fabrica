// Keep the preview self-contained. Embed compiler outputs without editing them.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const root = process.argv[2];
const read = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const wasm = file => readFileSync(join(root, file)).toString('base64');
const escape = source => source.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

process.stdout.write(read('preview.html.in')
  .replace('@scenarioModule', wasm('scenario/out/scenario.wasm'))
  .replace('@probeModule', wasm('probe/out/probe.wasm'))
  .replace('@directModule', wasm('direct.wasm'))
  .replace('@circuitSource', () => escape(read('counter.fab')))
  .replace('@interfaceSource', () => escape(readFileSync(join(root, 'interface/scenario.omg'), 'utf8')))
  .replace('@scenarioSource', () => escape(readFileSync(join(root, 'scenario/scenario.omg'), 'utf8'))));
