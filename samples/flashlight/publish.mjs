import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const module = (file) => readFileSync(join(process.argv[2], file)).toString('base64');
const sources = ['controller.fab', 'device.omg', '../../source/electrical/contacts.omg', 'verify.omg'];
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

process.stdout.write(
  read('preview.html.in')
    .replace('@style', () => read('style.css'))
    .replace('@scene', () => read('scene.js'))
    .replace('@workbench', () => read('workbench.js'))
    .replace('@device', module('browser/out/flashlight.wasm'))
    .replace('@direct', module('direct.wasm'))
    .replace('@sources', () =>
      sources.map((file) => '<h3>' + file + '</h3><pre>' + escape(read(file)) + '</pre>').join(''),
    ),
);
