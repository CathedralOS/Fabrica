// The catalog owns placement and names. Each kind binds an icon and inspector controls.
function flashlightComponents(records, properties) {
  const group = (label, ...fields) => ({ label, fields });
  const value = (key, label, read) => ({ key, label, read });
  const reading = (key, property, read, tone) => ({ key, property, label: property.label, read, tone });
  const note = (key, read) => ({ key, kind: 'note', read });
  const choice = (key, property, command, read, options) => ({
    key,
    property,
    label: property.label,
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
  const descriptor = (owner, key) => {
    const field = properties.find((p) => p.owner === owner && p.key === key);
    if (!field) throw new Error('Missing property ' + owner + '.' + key);
    return field;
  };
  const rail = reading(
    'rail',
    descriptor('supply', 'powered'),
    (s) => (s.powered ? 'Available' : 'Blocked'),
    (s) => (s.powered ? 'good' : 'warn'),
  );
  const output = reading(
    'led',
    descriptor('led', 'lit'),
    (s) => (s.lit ? 'On' : 'Off'),
    (s) => positive(s.lit),
  );
  const pin = reading(
    'pin',
    descriptor('pinRegister', 'pin'),
    (s) => s.pin,
    (s) => positive(s.pin),
  );
  const closed = descriptor('switch', 'closed');
  const power = {
    key: 'power',
    property: closed,
    label: closed.label,
    kind: 'toggle',
    command: 'power',
    read: (s) => s.switchOn,
    on: 'Closed',
    off: 'Open',
  };
  const cause = {
    ...note('reason', (s) => (s.powered ? s.instruction : s.blocked)),
    command: 'follow',
    link: (s) => {
      const { cause, prior } = s.explanation;
      if (prior?.tick) {
        return { caption: 'Go to ' + prior.action + ' at step ' + prior.tick, destination: { tick: prior.tick } };
      }
      if (prior) return;
      if (!cause.blockers.length) {
        const field = descriptor('firmware', 'slot' + cause.slot);
        return { caption: 'Inspect firmware slot ' + cause.slot, destination: field };
      }
      if (cause.blockers.length > 1)
        return { caption: 'Inspect power supply', destination: descriptor('supply', 'powered') };
      const { owner, key } = cause.blockers[0];
      return { caption: 'Inspect ' + contactNames[owner], destination: descriptor(owner, key) };
    },
  };
  const path = note('reason', (s) =>
    s.powered ? 'Both cells are seated correctly and the switch is closed.' : s.blocked,
  );
  const supply = group('Supply', power, rail, path);
  const presentation = {
    flashlight: () => ({
      icon: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
      groups: [group('Operation', power, rail, output, cause)],
    }),
    supply: () => ({
      icon: 'M14 2 4 14h7l-1 8 10-12h-7z',
      groups: [
        supply,
        group(
          'Model',
          value('arrangement', 'Connection', () => '2 × AA in series'),
          value('protection', 'Reverse polarity', () => 'Per cell'),
        ),
      ],
    }),
    cell: (id) => ({
      icon: 'M3 7h16v10H3zM21 10v4M6 12h4m-2-2v4m5-2h3',
      groups: [
        group(
          'Cell',
          value('type', 'Format', () => 'AA'),
          choice(
            id === 'cellA' ? 'rear' : 'front',
            descriptor(id, 'position'),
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
    }),
    contacts: (id) => ({
      icon: 'M2 12h4l2-6 4 12 4-12 2 6h4',
      groups: [
        ...propertyGroups(properties, id, (field) => ({
          ...field,
          read: (s) => (field.read(s) ? 'Yes' : 'No'),
        })),
        group('Supply', rail, path),
      ],
    }),
    switch: () => ({
      icon: 'M12 2v10M6 5a9 9 0 1 0 12 0',
      groups: [supply],
    }),
    controller: (id) => ({
      icon: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
      groups: [
        group('Firmware', action('program', 'Image', 'firmware', 'Inspect program ›')),
        ...propertyGroups(properties, id, (field) =>
          field.key === 'pin' ? { ...field, tone: (s) => positive(field.read(s)) } : field,
        ),
        group('Execution', cause),
      ],
    }),
    pcRegister: (id) => ({
      icon: 'M4 5h16v14H4zM7 9h2v6M13 9h4v6h-4z',
      groups: [
        ...propertyGroups(properties, id),
        group(
          'Counter',
          value('width', 'Width', () => descriptor(id, 'pc').bits + ' bits'),
          note('reason', (s) =>
            s.powered ? 'Advances one slot per powered edge and wraps after slot 3.' : s.blocked,
          ),
        ),
      ],
    }),
    firmware: (id) => ({
      icon: 'M5 3h14v18H5zM9 7h6M9 12h6M9 17h4',
      groups: [
        group(
          'Image',
          choice(
            'image',
            descriptor(id, 'image'),
            'image',
            (s) => s.image,
            (s) => [...s.programs],
          ),
          value('hex', 'Image', (s) => s.hex),
          action('load', 'Local file', 'load', 'Load byte…'),
          note('result', (s) => s.notice),
        ),
        ...propertyGroups(properties.filter((field) => field.key !== 'image'), id, (field) => {
          const index = ['slot0', 'slot1', 'slot2', 'slot3'].indexOf(field.key);
          if (index < 0) return field;
          return {
            ...field,
            read: (s) => s.slots[index],
            tone: (s) => positive(s.powered && index === s.executed),
          };
        }),
      ],
    }),
    pinRegister: () => ({
      icon: 'M2 16h5V7h10v9h5',
      groups: [
        group(
          'Register',
          pin,
          value('width', 'Width', () => descriptor('pinRegister', 'pin').bits + ' bit'),
          output,
          cause,
        ),
      ],
    }),
    led: () => ({
      icon: 'M8 16c0-4-3-4-3-8a7 7 0 1 1 14 0c0 4-3 4-3 8zM9 19h6m-5 3h4',
      groups: [group('Output', output, pin, rail, cause)],
    }),
    housing: () => ({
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
    }),
  };

  const nodes = new Map();
  let root;
  for (const { id, label, kind, parent } of records) {
    const panel = Object.hasOwn(presentation, kind)
      ? presentation[kind](id)
      : { groups: propertyGroups(properties, id) };
    const node = { id, label, ...panel };
    nodes.set(id, node);
    if (parent) (nodes.get(parent).children ??= []).push(node);
    else root = node;
  }
  return root;
}

const contactNames = { switch: 'switch', cellA: 'rear cell', cellB: 'front cell' };

function flashlightObservation(edge, programs, notice, explanation) {
  const { values } = edge;
  const cellA = values.cellA.position, cellB = values.cellB.position;
  const switchOn = !!values.switch.closed, image = values.firmware.image;
  const slots = [0, 1, 2, 3].map((index) => pinActions[values.firmware['slot' + index]]);
  const { cause, prior } = explanation;
  const causes = cause.blockers.map(({ owner, reason }) => contactNames[owner] + ' ' + reason);
  let instruction = '';
  if (!cause.blockers.length) {
    const level = cause.pin ? 'high' : 'low';
    const incoming = cause.before ? 'high' : 'low';
    const effect = cause.action === 'Toggle' ? 'Pin changed from ' + incoming + ' to ' + level :
      cause.action === 'Hold' ? 'Pin stayed ' + level : 'Pin is ' + level;
    instruction = 'Slot ' + cause.slot + ' executed ' + cause.action + '. ' + effect + '.';
    if (prior?.action === 'Initial') instruction += ' The pin started low.';
    if (prior?.action === 'Checkpoint')
      instruction += ' The incoming pin comes from a checkpoint. Earlier steps are unavailable.';
  }
  const { pin, pc } = values.controller;
  return {
    ...edge,
    cellA, cellB, switchOn, image, pc,
    pin,
    slots,
    programs,
    notice,
    powered: !!values.supply.powered,
    lit: !!values.led.lit,
    hex: '0x' + image.toString(16).padStart(2, '0').toUpperCase(),
    instruction,
    explanation,
    blocked: 'Power blocked — ' + causes.join(', ') + '. Reset clears the pin and PC.',
  };
}
