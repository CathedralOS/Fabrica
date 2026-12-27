// Read the same checked revision from the Omega Wasm adapter in both hosts.
// Micrometres remain integral until this boundary.
function evaluateHousing(measure, gap) {
  if (!Number.isInteger(gap) || gap < 0 || gap > 600 || gap % 50) {
    throw new RangeError('Choose a cap gap in 50 µm increments from 0 to 600 µm.');
  }
  function read(part, field) {
    const value = measure(gap, part, field);
    if (!Number.isInteger(value) || value === -9999) throw new Error('Rejected housing measurement');
    return value;
  }
  const parts = ['Barrel', 'Cap'].map((name, i) => {
    const count = read(i + 1, 0);
    if (count !== 6 && count !== 8) throw new Error('Unexpected turning profile');
    const profile = Array.from({ length: count }, (_, j) => [
      read(i + 1, 2 * j + 1) / 1000,
      read(i + 1, 2 * j + 2) / 1000,
    ]);
    return { name, profile };
  });
  return {
    parts,
    ok: read(0, 0) === 1,
    cell: read(0, 1) / 1000,
    stack: read(0, 2) / 1000,
    joint: read(0, 3) / 1000,
    wall: read(0, 4) / 1000,
    radius: read(0, 5) / 1000,
    length: read(0, 6) / 1000,
    contacts: read(0, 7) / 1000,
    surfaceError: read(0, 8) / 1000,
    chordError: read(0, 9) / 1000,
    minGap: read(0, 10) / 1000,
    minWall: read(0, 11) / 1000,
  };
}

if (typeof module !== 'undefined') module.exports = { evaluateHousing };
