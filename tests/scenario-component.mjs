// Check the compiler's inspection report in tests only. The report grants no
// authority to load or call the provider.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

function inspect(omega, artifact) {
  return execFileSync(omega, ['psi', 'inspect', '--artifact', artifact],
    { encoding: 'utf8', timeout: 30_000 }).split(/\r?\n/);
}

export function checkComponent(omega, artifact, verifier, provider, action, parameters) {
  const component = inspect(omega, artifact);
  const consumer = inspect(omega, verifier);
  assert.ok(component.includes('psi selected_machine=artifact entry=none'), artifact);
  const exports = component.filter(line => line.startsWith('provider_export '));
  assert.equal(exports.length, 1, artifact);
  const match = exports[0].match(/^provider_export schema=nominal\((package-owner\([^)]+\)),path\(Scenario\)\) application=Scenario provider=(\S+) boundary=(\S+) callable=(\S+)/);
  assert.ok(match, exports[0]);
  const [, owner, name, boundary, callable] = match;
  assert.equal(name, provider);
  assert.ok(component.some(line => line.startsWith(`boundary id=${boundary} identity=Scenario::${action} `)));
  const identity = type => `nominal(${owner},path(scenario.omg::${type}))`;
  const inputs = component.filter(line => line.startsWith(`parameter machine=${callable} `));
  assert.equal(inputs.length, parameters.length);
  parameters.forEach((type, index) => {
    assert.ok(inputs[index].includes(` index=${index} `) && inputs[index].includes(` type=${identity(type)} `), inputs[index]);
  });

  // Equal display names from a second copy of the interface do not suffice.
  for (const type of [...parameters, 'Command']) {
    const declaration = ` identity=${identity(type)} `;
    for (const report of [component, consumer]) {
      assert.ok(report.some(line => line.startsWith('type ') && line.includes(declaration)),
        `${artifact} and ${verifier} must share ${identity(type)}`);
    }
  }
}
