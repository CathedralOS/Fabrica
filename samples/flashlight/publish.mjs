import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import catalogReader from '../../source/distribution/inspector/catalog.js';
import originReader from '../../source/distribution/inspector/origins.js';
import locations from './locations.js';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const module = (file) => readFileSync(join(process.argv[2], file)).toString('base64');
const shared = (...files) =>
  files.map((file) => read('../../source/distribution/inspector/' + file)).join('\n');
const catalog = readFileSync(join(process.argv[2], 'components.fic'));
const { properties } = catalogReader.readInspectionCatalog(catalog);
const map = readFileSync(join(process.argv[2], 'controller.fso'));
const origins = originReader.readSignalOrigins(map);
if (
  origins.files.length !== 1 ||
  origins.files[0].path !== 'samples/flashlight/controller.fab' ||
  origins.files[0].source !== read('controller.fab')
)
  throw new Error('Rebuild signal origins from samples/flashlight/controller.fab');

const sources = [
  'catalog/main.omg',
  'device.omg',
  'readings/reading.omg',
  '../../source/electrical/contacts.omg',
  'verify.omg',
  'replay.omg',
  'housing.omg',
  '../../source/geometry/turning.omg',
].map((file) => ({ file, text: read(file) }));
locations.flashlightLocations(properties, origins, sources.find((s) => s.file === 'readings/reading.omg').text);
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

process.stdout.write(
  read('preview.html.in')
    .replace('@style', () => read('style.css'))
    .replace('@fitStyle', () => read('fit.css'))
    .replace('@manufacturing', () => read('../../source/manufacturing/three-mf.js'))
    .replace('@housing', () => read('housing.js'))
    .replace('@fitView', () => read('fit.js'))
    .replace('@inspectorStyle', () => shared('details.css', 'outliner.css', 'schematic.css'))
    .replace('@inspector', () =>
      shared(
        'catalog.js', 'origins.js', 'sources.js', 'properties.js', 'components.js',
        'details.js', 'outliner.js', 'camera.js', 'schematic.js',
      ),
    )
    .replace('@components', () => read('components.js') + '\n' + read('locations.js'))
    .replace('@origins', () => map.toString('base64'))
    .replace('@schematics', () => read('schematics.js'))
    .replace('@scene', () => read('scene.js'))
    .replace('@workbench', () => read('replay.js') + '\n' + read('workbench.js'))
    .replace('@catalog', () => catalog.toString('base64'))
    .replace('@device', module('browser/out/flashlight.wasm'))
    .replace('@direct', module('direct.wasm'))
    .replace('@sources', () =>
      sources.map(({ file, text }) =>
        '<pre hidden data-file="' + file + '"><span>' + escape(text) + '</span></pre>').join(''),
    ),
);
