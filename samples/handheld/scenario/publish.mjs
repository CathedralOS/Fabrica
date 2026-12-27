import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import origins from '../../../source/distribution/inspector/origins.js';
import runner from './run.js';

const [cli, root, board, image] = process.argv.slice(2);
const read = (name) => readFileSync(join(root, name));
const source = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const script = read('browser/out/button.wasm');
const map = read('board.fso');
const locations = origins.readSignalOrigins(map);
const { edges, inputs } = runner.runButtonScenario(script, read('direct.wasm'), readFileSync(image), locations);
const drives = inputs.flatMap(([edge, signal, level]) => ['--set', String(edge), locations.signals[signal].name, String(level)]);
const args = ['trace', board, '--rom', image, '--edges', String(edges), '--framebuffer', 'screen', '16', '16', ...drives];
const template = 'source/distribution/viewer/index.html';
const html = execFileSync(cli, [...args, '--viewer', template]).toString();
const scriptBlock = `<script type="application/octet-stream" id="buttonScript">${script.toString('base64')}</script>
<script type="application/octet-stream" id="boardOrigins">${map.toString('base64')}</script>
<script>
${source('../../../source/distribution/inspector/origins.js')}
${source('run.js')}
${source('replay.js')}
</script>`;
if (!html.includes('</body>')) throw new Error('Missing viewer body');
writeFileSync(root + '.ftrace', execFileSync(cli, args));
writeFileSync(root + '.html', html.replace('</body>', () => scriptBlock + '\n</body>'));
