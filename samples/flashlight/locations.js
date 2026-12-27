// Project bindings. Names identify the reader's dispatch arms even if the
// project changes selector numbers. Only the circuit sites come from FSO1.
function flashlightLocations(properties, origins, reading) {
  const signals = new Map(origins.signals.map((signal) => [signal.name, signal]));
  const circuit = new Map([
    ['POWERED', 'power'],
    ['PC', 'pc'],
    ['PIN', 'pin'],
    ['LED', 'led'],
    ['RESET', 'reset'],
    ['IMAGE', 'image'],
  ]);
  const lines = reading.split(/\r\n?|\n/);
  const selectors = new Map();
  const arms = new Map();
  function bind(table, key, value) {
    if (table.has(key)) throw new Error('Ambiguous reading site for ' + key);
    table.set(key, value);
  }
  lines.forEach((line, index) => {
    // Recognize only the two forms used by readings/reading.omg. Changes
    // to their spelling must fail publication instead of guessing a line.
    const constant = /^public const (\w+): u32 = (\d+)u32;$/.exec(line);
    if (constant) bind(selectors, Number(constant[2]), constant[1]);
    const arm = /^\s*selector == (\w+) ->/.exec(line);
    if (arm) bind(arms, arm[1], index + 1);
  });
  const locations = new Map();
  for (const { owner, key, selector } of properties) {
    const symbol = selectors.get(selector);
    const line = arms.get(symbol);
    if (!line) throw new Error('Missing Omega reading for ' + owner + '.' + key);
    const reader = Object.freeze({ file: 'readings/reading.omg', line });
    let signal = null;
    if (circuit.has(symbol)) {
      const name = circuit.get(symbol);
      const site = signals.get(name);
      if (!site) throw new Error('Missing controller signal ' + name);
      signal = Object.freeze({ file: 'controller.fab', line: site.line, name });
    }
    if (!locations.has(owner)) locations.set(owner, new Map());
    bind(locations.get(owner), key, Object.freeze({ reader, signal }));
  }
  return (owner, key) => locations.get(owner)?.get(key);
}

if (typeof module !== 'undefined') module.exports = { flashlightLocations };
