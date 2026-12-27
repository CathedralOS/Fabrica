// Stable component IDs connect the model to the scene and schematic.
// Only these properties and commands are presented to the inspector.
function flashlightComponents() {
  const group = (label, ...fields) => ({ label, fields });
  const value = (key, label, read, tone) => ({ key, label, read, tone });
  const note = (key, read) => ({ key, kind: 'note', read });
  const choice = (key, label, command, read, options) => ({
    key,
    label,
    kind: 'choice',
    command,
    read,
    options,
  });
  const action = (key, label, command, caption) => ({
    key,
    label,
    kind: 'action',
    command,
    read: () => caption,
  });
  const positive = (active) => (active ? 'good' : '');
  const rail = value(
    'rail',
    'Supply',
    (s) => (s.powered ? 'Available' : 'Blocked'),
    (s) => (s.powered ? 'good' : 'warn'),
  );
  const output = value(
    'led',
    'LED',
    (s) => (s.lit ? 'On' : 'Off'),
    (s) => positive(s.lit),
  );
  const pin = value(
    'pin',
    'Output pin',
    (s) => s.pin,
    (s) => positive(s.pin),
  );
  const power = {
    key: 'power',
    label: 'Switch',
    kind: 'toggle',
    command: 'power',
    read: (s) => s.switchOn,
    on: 'Closed',
    off: 'Open',
  };
  const cause = note('reason', (s) => (s.powered ? s.instruction : s.blocked));
  const path = note('reason', (s) =>
    s.powered ? 'Both cells are seated correctly and the switch is closed.' : s.blocked,
  );
  const supply = group('Supply', power, rail, path);
  const cell = (id, label, key) => ({
    id,
    label,
    icon: 'M3 7h16v10H3zM21 10v4M6 12h4m-2-2v4m5-2h3',
    groups: [
      group(
        'Cell',
        value('type', 'Format', () => 'AA'),
        choice(
          key,
          'Position',
          id,
          (s) => s[id],
          () => [
            [1, 'Seated'],
            [2, 'Reversed'],
            [0, 'Removed'],
          ],
        ),
        value('polarity', 'Positive end', (s) => ['—', 'Front', 'Rear'][s[id]]),
      ),
      group('Circuit', rail, path),
    ],
  });
  return {
    id: 'flashlight',
    label: 'Flashlight',
    icon: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
    groups: [group('Operation', power, rail, output, cause)],
    children: [
      {
        id: 'supply',
        label: 'Power supply',
        icon: 'M14 2 4 14h7l-1 8 10-12h-7z',
        groups: [
          supply,
          group(
            'Model',
            value('arrangement', 'Connection', () => '2 × AA in series'),
            value('protection', 'Reverse polarity', () => 'Per cell'),
          ),
        ],
        children: [
          cell('cellA', 'Rear cell', 'rear'),
          cell('cellB', 'Front cell', 'front'),
          {
            id: 'contacts',
            label: 'Contacts',
            icon: 'M2 12h4l2-6 4 12 4-12 2 6h4',
            groups: [
              group(
                'Series path',
                value('missing', 'Missing cell', (s) => (s.word & 32 ? 'Yes' : 'No')),
                value('reversed', 'Reversed cell', (s) => (s.word & 64 ? 'Yes' : 'No')),
                rail,
                path,
              ),
            ],
          },
          { id: 'switch', label: 'Switch', icon: 'M12 2v10M6 5a9 9 0 1 0 12 0', groups: [supply] },
        ],
      },
      {
        id: 'controller',
        label: 'Controller',
        icon: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
        children: [
          {
            id: 'pcRegister',
            label: 'Program counter',
            icon: 'M4 5h16v14H4zM7 9h2v6M13 9h4v6h-4z',
            groups: [
              group(
                'Register',
                value('pc', 'Value', (s) => s.word & 3),
                value('width', 'Width', () => '2 bits'),
                value('reset', 'Reset', (s) => s.word >> 7),
                note('reason', (s) =>
                  s.powered ? 'Advances one slot per powered edge and wraps after slot 3.' : s.blocked,
                ),
              ),
            ],
          },
          {
            id: 'firmware',
            label: 'Firmware',
            icon: 'M5 3h14v18H5zM9 7h6M9 12h6M9 17h4',
            groups: [
              group(
                'Image',
                choice(
                  'image',
                  'Program',
                  'image',
                  (s) => s.image,
                  (s) => [...s.programs],
                ),
                value('hex', 'Image', (s) => s.hex),
                action('load', 'Local file', 'load', 'Load byte…'),
                note('result', (s) => s.notice),
              ),
              group(
                'Instructions',
                ...[0, 1, 2, 3].map((index) =>
                  value(
                    'slot' + index,
                    'Slot ' + index,
                    (s) => s.slots[index],
                    (s) => positive(s.powered && index === s.executed),
                  ),
                ),
              ),
            ],
          },
          {
            id: 'pinRegister',
            label: 'Output pin',
            icon: 'M2 16h5V7h10v9h5',
            groups: [
              group(
                'Register',
                pin,
                value('width', 'Width', () => '1 bit'),
                output,
                cause,
              ),
            ],
          },
        ],
        groups: [
          group('Firmware', action('program', 'Image', 'firmware', 'Inspect program ›')),
          group(
            'Registers',
            value('pc', 'Program counter', (s) => s.word & 3),
            value('reset', 'Reset', (s) => s.word >> 7),
            pin,
            cause,
          ),
        ],
      },
      {
        id: 'led',
        label: 'LED',
        icon: 'M8 16c0-4-3-4-3-8a7 7 0 1 1 14 0c0 4-3 4-3 8zM9 19h6m-5 3h4',
        groups: [group('Output', output, pin, rail, cause)],
      },
      {
        id: 'housing',
        label: 'Housing',
        icon: 'M4 7a8 4 0 1 0 16 0 8 4 0 1 0-16 0v10a8 4 0 0 0 16 0V7',
        groups: [
          group(
            'Mechanical',
            value('parts', 'Parts', () => 'Barrel + cap'),
            action('openFit', 'Prototype', 'fit', 'Check fit…'),
            note(
              'reason',
              () =>
                'The 3D model illustrates operation. Use the dimensioned section to check clearances and export a 3MF fit prototype.',
            ),
          ),
        ],
      },
    ],
  };
}

function flashlightObservation(edge, programs, notice) {
  const { cellA, cellB, switchOn, image } = edge.inputs;
  const codes = ['Hold', 'Set', 'Clear', 'Toggle'];
  const slots = [0, 1, 2, 3].map((index) => codes[(image >> (2 * index)) & 3]);
  const causes = [];
  if (!switchOn) causes.push('switch open');
  for (const [name, value] of [
    ['rear', cellA],
    ['front', cellB],
  ]) {
    if (value !== 1) causes.push(name + ' cell ' + (value === 0 ? 'removed' : 'reversed'));
  }
  const pin = (edge.word >> 2) & 1;
  return {
    ...edge,
    ...edge.inputs,
    pin,
    slots,
    programs,
    notice,
    powered: !!(edge.word & 16),
    lit: !!(edge.word & 8),
    hex: '0x' + image.toString(16).padStart(2, '0').toUpperCase(),
    instruction:
      'Slot ' + edge.executed + ' executed ' + slots[edge.executed] + '. Pin is ' + (pin ? 'high.' : 'low.'),
    blocked: 'Power blocked — ' + causes.join(', ') + '. Reset clears the pin and PC.',
  };
}
