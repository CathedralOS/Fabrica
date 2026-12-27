// Logical dependencies, not physical connections. All values are post-edge.
function flashlightSchematics() {
  const power = (s) => s.powered;
  const pin = (s) => s.pin;
  const seated = (id) => (s) => s[id] === 1;
  const position = (id) => (s) => ['Removed', 'Seated', 'Reversed'][s[id]];
  const protectedPath = (s) => !s.values.contacts.missing && !s.values.contacts.reversed;
  const block = (id, x, y, w, read, active) => ({ id, x, y, w, read, active });
  const supplyNet = { net: 'flashlight.power', active: power };
  const pinNet = { net: 'flashlight.pin', active: pin };
  const port = (id, label, x, y, w, { net, active }) => ({
    net,
    id,
    label,
    x,
    y,
    w,
    read: (s) => Number(active(s)),
    active,
  });
  const wire = (active, points, label, dot) => ({ active, points, label, dot });
  const route = (signal, points, label, dot) => ({ ...signal, points, label, dot });
  return {
    flashlight: {
      description: 'The supply enables the controller and the LED. The controller pin drives the LED.',
      width: 780,
      height: 244,
      blocks: [
        block('supply', 16, 40, 190, (s) => (s.powered ? 'Available' : 'Blocked'), power),
        block(
          'controller',
          295,
          40,
          190,
          (s) => (s.powered ? 'PC ' + s.pc + '  ·  Pin ' + s.pin : 'Reset'),
          power,
        ),
        block(
          'led',
          574,
          40,
          190,
          (s) => (s.lit ? 'On' : 'Off'),
          (s) => s.lit,
        ),
      ],
      wires: [
        route(
          supplyNet,
          [
            [206, 92],
            [295, 92],
          ],
          ['Power', 250, 79],
        ),
        route(
          pinNet,
          [
            [485, 92],
            [574, 92],
          ],
          ['Pin', 529, 79],
        ),
        route(
          supplyNet,
          [
            [250, 92],
            [250, 211],
            [669, 211],
            [669, 144],
          ],
          ['Enable', 460, 198],
          [250, 92],
        ),
      ],
    },
    supply: {
      description: 'Both cells must be seated and the switch closed to enable the power output.',
      width: 780,
      height: 286,
      blocks: [
        block('cellA', 16, 18, 156, position('cellA'), seated('cellA')),
        block('cellB', 16, 164, 156, position('cellB'), seated('cellB')),
        block('contacts', 236, 91, 146, (s) => (protectedPath(s) ? 'Both seated' : 'Blocked'), protectedPath),
        block(
          'switch',
          438,
          91,
          136,
          (s) => (s.switchOn ? 'Closed' : 'Open'),
          (s) => s.switchOn,
        ),
      ],
      ports: [port('power', 'Power out', 628, 122, 136, supplyNet)],
      wires: [
        wire(seated('cellA'), [
          [172, 70],
          [204, 70],
          [204, 124],
          [236, 124],
        ]),
        wire(seated('cellB'), [
          [172, 216],
          [204, 216],
          [204, 162],
          [236, 162],
        ]),
        wire(protectedPath, [
          [382, 143],
          [438, 143],
        ]),
        wire(power, [
          [574, 143],
          [628, 143],
        ]),
      ],
    },
    controller: {
      description:
        'Power enables both registers. The counter selects the next firmware instruction for the pin.',
      width: 780,
      height: 266,
      blocks: [
        block('pcRegister', 16, 26, 188, (s) => 'Index ' + s.pc, power),
        block('firmware', 286, 26, 168, (s) => s.hex + ' · ' + s.slots[s.pc], power),
        block('pinRegister', 544, 26, 160, (s) => (s.pin ? 'High · 1' : 'Low · 0'), pin),
      ],
      ports: [
        port('power', 'Power in', 16, 198, 128, supplyNet),
        port('pin', 'Pin out', 636, 198, 128, pinNet),
      ],
      wires: [
        wire(
          power,
          [
            [204, 78],
            [286, 78],
          ],
          ['Index', 245, 65],
        ),
        wire(
          power,
          [
            [454, 78],
            [544, 78],
          ],
          ['Opcode', 499, 65],
        ),
        wire(
          power,
          [
            [144, 219],
            [594, 219],
            [594, 130],
          ],
          ['Enable', 370, 206],
        ),
        wire(
          power,
          [
            [172, 219],
            [172, 130],
          ],
          undefined,
          [172, 219],
        ),
        wire(pin, [
          [704, 78],
          [740, 78],
          [740, 198],
        ]),
      ],
    },
  };
}
