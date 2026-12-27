// Local X runs from the tail spring to the lens. Angles run from +Y to +Z.
// The same depth test resolves the visible surface and the part under the pointer.
function createScene(canvas, onPick, navigation) {
  const ctx = canvas.getContext('2d');
  const surface = document.createElement('canvas');
  const paint = surface.getContext('2d');
  const parts = ['', 'housing', 'cellA', 'cellB', 'contacts', 'controller', 'switch', 'led'];
  const { sin, cos, PI, hypot, min, max, round } = Math;
  const tau = 2 * PI;
  const clamp = (x, a, b) => min(b, max(a, x));
  const state = { cellA: 1, cellB: 1, xray: true };
  let frame, width, height, depth, hits, image, framing, tilt, yaw;
  let pixels, project, part, texture, focal, centerY;
  let reflector = false,
    moving = false,
    settle;
  const graphite = 0x36414d,
    dark = 0x18202c,
    rubber = 0x101620,
    edge = 0x6b7885;
  const steel = 0xb8c6cc,
    orange = 0xf47521,
    copper = 0xe59652,
    gold = 0xffc561;
  const point = (x, r, t) => [x, r * cos(t), r * sin(t)];
  const add = (p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const norm = (p) => {
    const length = hypot(...p);
    return p.map((v) => v / length);
  };

  // Wrap a print around the cylindrical jacket. The positive cap can face either way.
  function jacket(reversed) {
    const label = document.createElement('canvas');
    label.width = 800;
    label.height = 1024;
    const g = label.getContext('2d');
    if (reversed) {
      g.translate(800, 0);
      g.scale(-1, 1);
    }
    g.fillStyle = '#efad35';
    g.fillRect(0, 0, 800, 1024);
    g.fillStyle = '#161c24';
    g.fillRect(608, 0, 192, 1024);
    g.fillStyle = '#f17128';
    g.fillRect(600, 0, 11, 1024);
    g.fillStyle = '#8a5218';
    g.fillRect(25, 0, 4, 1024);
    g.fillStyle = '#fee09a';
    g.fillRect(34, 0, 4, 1024);
    for (const y of [195, 707]) {
      g.fillStyle = '#fff7e1';
      g.fillRect(665, y - 6, 76, 12);
      g.fillRect(697, y - 38, 12, 76);
      g.fillStyle = '#292218';
      g.fillRect(80, y - 6, 62, 12);
    }
    if (reversed) g.setTransform(1, 0, 0, 1, 0, 0);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const center = reversed ? 432 : 368;
    for (const y of [195, 707]) {
      g.fillStyle = '#211f1b';
      g.font = 'italic 900 134px Arial';
      g.fillText('AA', center, y);
      for (let i = 0; i < 35; i++) g.fillRect(center - 113 + i * 6, y - 217, 1 + (i % 4), 70);
    }
    return new Uint32Array(g.getImageData(0, 0, 800, 1024).data.buffer);
  }
  const labels = [jacket(false), jacket(true)];

  // Clip in view space before dividing by depth. Interpolate UV/depth and
  // reciprocal depth across each span for perspective-correct labels.
  const near = -0.05;
  function screen(v) {
    if (v.projected) return v.projected;
    const q = -1 / v[2];
    const p = [width / 2 + focal * q * v[0], centerY + focal * q * v[1], q];
    if (v.length > 3) p.push(v[3] * q, v[4] * q);
    v.projected = p;
    return p;
  }
  function clip(vertices) {
    const result = [];
    let a = vertices.at(-1);
    for (const b of vertices) {
      if (a[2] <= near !== b[2] <= near) {
        const t = (near - a[2]) / (b[2] - a[2]);
        result.push(screen(a.map((v, i) => v + t * (b[i] - v))));
      }
      if (b[2] <= near) result.push(screen(b));
      a = b;
    }
    return result;
  }

  // Scan each triangle with incremental barycentric coordinates.
  function triangle(a, b, c, color, light, shine) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      vx = c[0] - a[0],
      vy = c[1] - a[1];
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 0.0001) return;
    const x0 = max(0, Math.ceil(min(a[0], b[0], c[0]))),
      x1 = min(width - 1, Math.floor(max(a[0], b[0], c[0])));
    const y0 = max(0, Math.ceil(min(a[1], b[1], c[1]))),
      y1 = min(height - 1, Math.floor(max(a[1], b[1], c[1])));
    if (x0 > x1 || y0 > y1) return;
    const dx = vy / det,
      dy = -vx / det,
      ex = -uy / det,
      ey = ux / det;
    const dz = b[2] - a[2],
      ez = c[2] - a[2];
    const red = min(255, (color >> 16) * light + shine) | 0;
    const green = min(255, ((color >> 8) & 255) * light + shine) | 0;
    const blue = min(255, (color & 255) * light + shine) | 0;
    const solid = 0xff000000 | (blue << 16) | (green << 8) | red;
    for (let y = y0; y <= y1; y++) {
      let s = (x0 - a[0]) * dx + (y - a[1]) * dy,
        t = (x0 - a[0]) * ex + (y - a[1]) * ey;
      // Clip each span against s >= 0, t >= 0 and s+t <= 1. Long,
      // narrow triangles on the end caps cover very little of their box.
      const begin = Math.ceil(
        max(
          0,
          dx > 0 ? (-1e-6 - s) / dx : 0,
          ex > 0 ? (-1e-6 - t) / ex : 0,
          dx + ex < 0 ? (1.000001 - s - t) / (dx + ex) : 0,
        ),
      );
      const end = Math.floor(
        min(
          x1 - x0,
          dx < 0 ? (-1e-6 - s) / dx : Infinity,
          ex < 0 ? (-1e-6 - t) / ex : Infinity,
          dx + ex > 0 ? (1.000001 - s - t) / (dx + ex) : Infinity,
        ),
      );
      if (begin > end) continue;
      s += dx * begin;
      t += ex * begin;
      for (let x = begin, i = y * width + x0 + begin; x <= end; x++, i++, s += dx, t += ex) {
        if (s < -1e-6 || t < -1e-6 || s + t > 1.000001) continue;
        const z = a[2] + s * dz + t * ez;
        if (z <= depth[i]) continue;
        depth[i] = z;
        hits[i] = part;
        if (!texture) {
          pixels[i] = solid;
          continue;
        }
        const u = a[3] + s * (b[3] - a[3]) + t * (c[3] - a[3]);
        const v = a[4] + s * (b[4] - a[4]) + t * (c[4] - a[4]);
        const tex = texture[((v / z) & 1023) * 800 + clamp((u / z) | 0, 0, 799)];
        pixels[i] =
          0xff000000 |
          (min(255, (tex & 255) * light + shine) | 0) |
          (min(255, ((tex >> 8) & 255) * light + shine) << 8) |
          (min(255, ((tex >> 16) & 255) * light + shine) << 16);
      }
    }
  }

  // Two broad soft boxes and a narrow rim catch the turned metal edges.
  function face(a, b, c, d, color, gloss = 0.3) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let [x, y, z] = cross(ab, ac);
    const l = hypot(x, y, z);
    if (l < 1e-7) {
      if (a !== d) face(a, c, d, a, color, gloss);
      return;
    }
    const dir = (z < 0 ? -1 : 1) / l;
    x *= dir;
    y *= dir;
    z *= dir;
    const key = max(0, -0.32 * x - 0.79 * y + 0.52 * z);
    const fill = max(0, 0.72 * x + 0.6 * y + 0.35 * z);
    let light = gloss < 0 ? 1 : 0.4 + 0.69 * key + 0.24 * fill + 0.15 * z;
    let spec =
      gloss < 0
        ? 0
        : gloss *
          (128 * max(0, -0.18 * x - 0.53 * y + 0.829 * z) ** 40 +
            110 * max(0, 0.32 * x + 0.78 * y + 0.536 * z) ** 36 +
            62 * (1 - z) ** 3);
    if (gloss > 0) {
      // Thin reflected strips give the knurling and polished foil their sheen.
      const softbox = Math.exp(-38 * (y + 0.36) ** 2);
      spec +=
        gloss *
        (47 * softbox + 84 * Math.exp(-480 * (y + 0.45) ** 2) + 45 * Math.exp(-120 * (y - 0.65) ** 2));
      light += 0.06 * softbox;
    }
    if (reflector) {
      const reflection = sin(x * 17 + y * 10 + z * 13);
      light = 0.51 + 0.27 * reflection + 0.16 * sin(17 * z + x * 40);
      spec = 125 * max(0, reflection) ** 10 + 38;
    }
    if (max(a[2], b[2], c[2], d[2]) <= near) {
      triangle(screen(a), screen(b), screen(c), color, light, spec);
      triangle(screen(a), screen(c), screen(d), color, light, spec);
    } else if (min(a[2], b[2], c[2], d[2]) <= near) {
      const poly = clip([a, b, c, d]);
      for (let i = 2; i < poly.length; i++) triangle(poly[0], poly[i - 1], poly[i], color, light, spec);
    }
  }

  // Revolve a profile of [axial position, radius, finish] about a chosen axis.
  let offset = 0;
  const axial = (x, r, t) => point(x + offset, r, t);
  function turn(profile, gloss = 0.5, start = 0, end = tau, axis = axial, steps = 72) {
    if (moving) steps = max(8, round(steps / 3));
    const section = (t) => profile.map(([x, r]) => project(axis(x, r, t)));
    let a = section(start);
    for (let k = 1; k <= steps; k++) {
      const b = section(start + ((end - start) * k) / steps);
      for (let j = 1; j < b.length; j++) face(a[j - 1], b[j - 1], b[j], a[j], profile[j][2], gloss);
      a = b;
    }
  }
  function drum(x, w, r, color, gloss = 0.5, bevel = 0.025, axis = axial, steps = 72) {
    const b = min(bevel, w * 0.28, r * 0.22);
    turn(
      [
        [x, 0],
        [x, r - b, color],
        [x + b, r, color],
        [x + w - b, r, color],
        [x + w, r - b, color],
        [x + w, 0, color],
      ],
      gloss,
      0,
      tau,
      axis,
      steps,
    );
  }
  function box(x, y, z, w, h, d, color, gloss = 0.1) {
    const v = Array.from({ length: 8 }, (_, i) =>
      project([x + offset + (i & 1 ? w : 0), y + (i & 2 ? h : 0), z + (i & 4 ? d : 0)]),
    );
    for (const [a, b, c, e] of [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 3, 7, 5],
    ])
      face(v[a], v[b], v[c], v[e], color, gloss);
  }
  function wire(path, r, color) {
    let previous;
    for (let i = 0; i < path.length; i++) {
      const p = path[max(0, i - 1)],
        q = path[min(i + 1, path.length - 1)],
        v = norm(q.map((x, k) => x - p[k]));
      const u = norm(cross(v, Math.abs(v[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        b = cross(v, u);
      const ring = (s, t) =>
        project(
          add(
            s,
            u.map((x, k) => r * (x * cos(t) + b[k] * sin(t))),
          ),
        );
      const sides = moving ? 5 : 10;
      const current = Array.from({ length: sides }, (_, j) => ring(path[i], (tau * j) / sides));
      if (previous)
        for (let j = 0; j < sides; j++) {
          const k = (j + 1) % sides;
          face(previous[j], previous[k], current[k], current[j], color, 0.68);
        }
      previous = current;
    }
  }

  function battery(x, level, id) {
    if (!level) return;
    part = id;
    const reversed = level === 2;
    offset = x;
    drum(-1.63, 3.26, 0.715, 0x946320);
    drum(-1.655, 0.065, 0.659, steel, 0.65);
    drum(1.59, 0.065, 0.659, steel, 0.65);
    for (const end of [-1, 1]) {
      const x = 1.656 * end;
      turn(
        [
          [x, 0.58],
          [x + 0.008 * end, 0.56, edge],
          [x + 0.008 * end, 0.52, steel],
          [x, 0.51, dark],
        ],
        0.7,
      );
      turn(
        [
          [x, 0.35],
          [x + 0.009 * end, 0.32, edge],
          [x + 0.009 * end, 0.26, graphite],
        ],
        0.6,
      );
    }
    drum(reversed ? -1.77 : 1.65, 0.12, 0.225, steel, 0.84);
    texture = labels[+reversed];
    function pair(t) {
      const a = project(axial(-1.61, 0.729, t)),
        b = project(axial(1.61, 0.729, t));
      a.push(0, (t / tau) * 1024);
      b.push(800, (t / tau) * 1024);
      return [a, b];
    }
    let [a, b] = pair(0);
    for (let i = 1; i <= 120; i++) {
      const [c, d] = pair((i * tau) / 120);
      face(a, c, d, b, 0, 0.46);
      a = c;
      b = d;
    }
    texture = null;
    drum(reversed ? -1.64 : 1.58, 0.06, 0.732, dark);
    drum(reversed ? 1.58 : -1.64, 0.06, 0.732, gold, 0.7);
  }

  function spring(x, length) {
    part = 4;
    const points = [];
    for (let i = 0; i <= 84; i++) {
      const t = i / 84;
      points.push(point(x + length * t, 0.41 - 0.13 * t, tau * 3.5 * t));
    }
    wire(points, 0.043, copper);
  }

  function barrel(x, w, cut) {
    const start = cut ? 2.67 : 0,
      end = cut ? 5.84 : tau;
    const r = 1.095;
    turn(
      [
        [x, 0.97],
        [x, r - 0.04, edge],
        [x + 0.04, r, graphite],
        [x + w - 0.04, r, graphite],
        [x + w, r - 0.04, edge],
        [x + w, 0.97, steel],
        [x, 0.97, dark],
      ],
      0.48,
      start,
      end,
    );
    if (cut)
      for (const t of [start, end]) {
        const p = (a, b) => project(axial(a, b, t));
        face(p(x, 0.97), p(x, r), p(x + w, r), p(x + w, 0.97), edge, 0.5);
        face(p(x, 1.04), p(x, 1.07), p(x + w, 1.07), p(x + w, 1.04), steel, 0.6);
      }
    const rings = round(w * 3.4);
    for (let k = 0; k < rings; k++) {
      const a = x + 0.22 + (k * (w - 0.43)) / (rings - 1);
      turn(
        [
          [a - 0.055, r],
          [a - 0.035, 1.13, dark],
          [a + 0.035, 1.13, graphite],
          [a + 0.055, r, edge],
        ],
        0.36,
        start,
        end,
        axial,
        42,
      );
    }
  }

  function circuit(gap) {
    part = 5;
    offset = 0.085 + gap * 1.35;
    // Populated PCB, edge traces, header and switch leads.
    box(2.49, -0.65, 0.02, 1.63, 1.36, 0.115, 0x179780);
    for (let i = 0; i < 9; i++) {
      box(2.54 + i * 0.175, -0.6, 0.141, 0.088, 0.135, 0.023, copper);
      box(2.56 + i * 0.175, -0.49, 0.14, 0.03, 0.21 + (i % 3) * 0.26, 0.02, 0x61ceb2);
    }
    box(2.97, -0.24, 0.17, 0.61, 0.52, 0.14, rubber);
    box(3.01, 0.15, 0.315, 0.066, 0.061, 0.012, edge);
    for (let i = 0; i < 4; i++)
      for (const side of [2.86, 3.58]) box(side, -0.19 + i * 0.125, 0.21, 0.114, 0.062, 0.06, steel, 0.76);
    for (let i = 0; i < 3; i++) {
      box(2.6, -0.2 + 0.24 * i, 0.18, 0.16, 0.12, 0.09, 0xe4b276);
      box(2.6, -0.2 + 0.24 * i, 0.18, 0.042, 0.12, 0.1, steel);
    }
    box(3.76, -0.26, 0.17, 0.21, 0.57, 0.18, dark);
    box(3.76, 0.23, 0.18, 0.21, 0.08, 0.19, steel);
    box(3.07, 0.45, 0.16, 0.29, 0.12, 0.09, state.powered ? 0x60fadb : 0x193943, -1);
    for (const side of [2.79, 3.76]) box(side, 0.5, 0.015, 0.065, 0.51 + gap * 0.56, 0.12, copper);
    for (const side of [-1, 1]) {
      wire(
        [
          [offset + 4, side * 0.26, 0.21],
          [offset + 4.25, side * 0.28, 0.22],
          [offset + 4.46, side * 0.2, 0.27],
          [4.57 + gap * 2, side * 0.2, 0.27],
        ],
        0.042,
        side === 1 ? 0xec5534 : rubber,
      );
      box(3.84, side * 0.45, 0.157, 0.14, 0.1, 0.048, gold);
    }
    part = 6;
    const button = (x, r, t) => [3.27 + offset + r * cos(t), x + gap * 0.58, r * sin(t)];
    drum(0.85, 0.24, 0.68, dark, 0.52, 0.05, button);
    drum(1.06, 0.13, 0.616, orange, 0.6, 0.035, button);
    drum(1.16, 0.09, 0.517, rubber, 0.25, 0.02, button);
    const press = state.switchOn ? -0.11 : 0;
    drum(1.22 + press, 0.214, 0.454, state.switchOn ? 0xff9740 : orange, 0.2, 0.065, button);
    const mark = state.switchOn ? 0xfff7ba : 0x5b2518;
    const height = 1.442 + press;
    wire(
      Array.from({ length: 23 }, (_, i) => button(height, 0.216, -0.94 + i * 0.228)),
      0.027,
      mark,
    );
    wire(
      [
        [3.27 + offset, height, -0.3],
        [3.27 + offset, height, -0.02],
      ],
      0.029,
      mark,
    );
  }

  function model() {
    const gap = state.exploded ? 1 : 0,
      cut = state.xray || gap;
    part = 1;
    offset = -gap * 2.15;
    drum(-6.15, 1.02, 1.22, dark, 0.53, 0.12);
    for (let i = 0; i < 6; i++) drum(-6.02 + i * 0.12, 0.083, 1.245, graphite, 0.55);
    drum(-5.285, 0.18, 1.23, orange, 0.62);
    drum(-5.11, 0.09, 1.14, graphite, 0.65);
    drum(-5.02, 0.012, 0.9, dark, 0.17);
    drum(-5, 0.025, 0.63, copper, 0.52);
    drum(-4.975, 0.013, 0.52, edge, 0.56);
    spring(-4.96 + offset, 0.41 + gap * 0.1);
    part = 1;
    offset = -gap * 1.28;
    barrel(-5.02, 3.93, cut);
    battery(-2.91 - gap * 1.22, state.cellA, 2);
    part = 4;
    offset = -gap * 0.56;
    drum(-1.135, 0.08, 0.918, dark);
    drum(-1.16, 0.125, 0.38, copper, 0.85);
    spring(-1.04 + offset, 0.266);
    part = 1;
    offset = gap * 0.08;
    barrel(-1.035, 5.52, cut);
    turn(
      [
        [-1.16, 1.104],
        [-1.14, 1.15, orange],
        [-1.03, 1.15, orange],
        [-1.004, 1.096, copper],
      ],
      0.52,
      cut ? 2.67 : 0,
      cut ? 5.84 : tau,
    );
    battery(0.87 + gap * 0.08, state.cellB, 3);
    part = 4;
    offset = gap * 0.76;
    drum(2.63, 0.086, 0.48, copper, 0.88);
    circuit(gap);
    part = 1;
    offset = 0.53 + gap * 2;
    drum(3.96, 0.33, 1.27, graphite, 0.62, 0.065);
    drum(4.24, 0.219, 1.3, orange, 0.63, 0.04);
    drum(4.45, 0.144, 1.28, dark);
    turn(
      [
        [4.56, 1.24],
        [5.62, 1.754, graphite],
        [6.56, 1.754, graphite],
      ],
      0.55,
    );
    for (let i = 0; i < 5; i++) {
      const x = 4.64 + i * 0.196,
        r = 1.4 + i * 0.098;
      drum(x, 0.113, r, graphite, 0.57);
    }
    drum(5.6, 0.16, 1.808, dark);
    drum(5.75, 0.125, 1.826, orange, 0.54);
    drum(5.875, 0.104, 1.807, dark);
    // A turned bezel frames the silver reflector and recessed emitter.
    turn(
      [
        [5.97, 1.755],
        [6.52, 1.755, graphite],
        [6.63, 1.67, edge],
        [6.63, 1.546, graphite],
        [6.57, 1.49, dark],
        [6.49, 1.49, steel],
      ],
      0.64,
    );
    for (let i = 0; i < 3; i++) {
      const x = 6.026 + i * 0.162;
      turn(
        [
          [x, 1.75],
          [x + 0.03, 1.79, edge],
          [x + 0.11, 1.79, graphite],
          [x + 0.13, 1.75, dark],
        ],
        0.4,
      );
    }
    part = 7;
    const lamp = state.lit;
    // A shallow parabolic cup, silvered beneath the front lens.
    reflector = true;
    turn(
      Array.from({ length: 15 }, (_, i) => {
        const r = 1.49 - i * 0.079;
        return [6.16 + 0.15 * r * r, r, lamp ? 0xffeec8 : 0xb7d5ed];
      }),
      0.92,
      0,
      tau,
      axial,
      96,
    );
    reflector = false;
    turn(
      [
        [6.48, 1.49],
        [6.515, 1.463, dark],
        [6.519, 1.431, steel],
        [6.51, 1.41, edge],
      ],
      0.95,
    );
    drum(6.13, 0.07, 0.411, gold, 0.65);
    drum(6.19, 0.07, 0.29, lamp ? 0xfff7c7 : 0xffb63d, -1);
    drum(6.255, 0.03, 0.19, lamp ? 0xffffff : 0xffef9b, -1);
    return project([6.29 + offset, 0, 0]);
  }

  function render() {
    frame = 0;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = min(moving ? 0.82 : 2, Math.sqrt(1900000 / (w * h)));
    const W = round(w * dpr),
      H = round(h * dpr);
    if (!W || !H) return;
    if (W !== width || H !== height) {
      width = canvas.width = surface.width = W;
      height = canvas.height = surface.height = H;
      image = paint.createImageData(width, height);
      pixels = new Uint32Array(image.data.buffer);
      depth = new Float32Array(width * height);
      hits = new Uint8Array(width * height);
    }
    depth.fill(-Infinity);
    hits.fill(0);
    pixels.fill(0);
    // Stage the assembly diagonally, then transform it into the camera's
    // coordinate frame. Resizing keeps a framed part inside the usable area.
    const top = parseFloat(getComputedStyle(canvas).getPropertyValue('--overhead')) || 0;
    const usable = max(h - top, 1);
    const gap = Number(!!state.exploded);
    centerY = (height + top * dpr) / 2;
    focal = 1.85 * max(width, usable * dpr) * camera.lens();
    if (framing === 'all' || tilt === undefined) {
      tilt = 0.415 + clamp((1.4 - w / usable) * 0.63, 0, 0.66);
      yaw = 0.51;
    }
    const cy = cos(yaw),
      sy = sin(yaw),
      cr = cos(0.355),
      sr = sin(0.355),
      ct = cos(tilt),
      st = sin(tilt);
    function stage([x, y, z]) {
      const a = y * cr - z * sr,
        b = y * sr + z * cr,
        u = x * cy - b * sy;
      return [ct * u - st * a, st * u + ct * a, x * sy + b * cy];
    }
    if (framing) {
      const extent = gap ? 17.43 : 13.23;
      const targets = {
        cellA: [-2.91 - gap * 1.22, 0, 0, 4.7, 4.3],
        cellB: [0.87 + gap * 0.08, 0, 0, 4.7, 4.3],
        contacts: [-1.1 - gap * 0.56, 0, 0, 3.6, 3.5],
        controller: [3.38 + gap * 1.35, 0, 0.2, 3.4, 3.1],
        switch: [3.355 + gap * 1.35, 1.15 + gap * 0.58, 0, 2.9, 2.45],
        led: [6.95 + gap * 2, 0, 0, 5.2, 5.0],
      };
      const [x, y, z, sx, sy] = targets[framing] || [
        1.42 + gap * 0.18,
        0,
        0,
        (extent * Math.abs(ct) * 0.89 + 2.35) / 0.933,
        (extent * Math.abs(st) * 0.89 + 3.05) / 0.933,
      ];
      camera.place(stage([x, y, z]), focal * max(sx / width, sy / (usable * dpr)), focal / dpr, framing === 'all');
    }
    project = (p) => camera.view(stage(p));
    const lamp = model();
    const selected = parts.indexOf(state.selected);
    if (selected > 0) {
      const r = max(1, round(1.3 * dpr));
      for (let i = 0; i < hits.length; i++)
        if (
          hits[i] === selected &&
          (hits[i - r] !== selected ||
            hits[i + r] !== selected ||
            hits[i - width * r] !== selected ||
            hits[i + width * r] !== selected)
        )
          pixels[i] = 0xffb8ec68;
    }
    paint.putImageData(image, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.shadowColor = moving ? 'transparent' : '#000b';
    ctx.shadowOffsetY = 12 * dpr;
    ctx.shadowBlur = 16 * dpr;
    ctx.drawImage(surface, 0, 0);
    ctx.shadowColor = 'transparent';
    const front = project([6.39 + offset, 0, 0]);
    if (state.lit && lamp[2] < near && front[2] > lamp[2] && front[2] < near) {
      const [x, y, q] = screen(lamp);
      const [fx, fy] = screen(front);
      const scale = min(focal * q, height * 0.31);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(fy - y, fx - x));
      ctx.globalCompositeOperation = 'lighter';
      const length = scale * 7;
      const beam = ctx.createLinearGradient(0, 0, length, 0);
      beam.addColorStop(0, '#ffdb865e');
      beam.addColorStop(1, '#ffdb8600');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0.28 * scale, -scale * 1.21);
      ctx.lineTo(length, -scale * 2.9);
      ctx.lineTo(length, scale * 2.9);
      ctx.lineTo(0.28 * scale, scale * 1.21);
      ctx.fill();
      const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, 2.96 * scale);
      flare.addColorStop(0, '#fffff8');
      flare.addColorStop(0.22, '#ffca76d0');
      flare.addColorStop(0.56, '#ffbc5038');
      flare.addColorStop(1, '#ffbd5700');
      ctx.fillStyle = flare;
      ctx.fillRect(-3 * scale, -3 * scale, 6 * scale, 6 * scale);
      ctx.restore();
    }
  }

  function draw() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function navigate() {
    framing = null;
    moving = true;
    clearTimeout(settle);
    settle = setTimeout(() => {
      moving = false;
      draw();
    }, 130);
    draw();
  }
  function framePart(part) {
    camera.cancel();
    clearTimeout(settle);
    moving = false;
    framing = part;
    draw();
  }
  function resetView() {
    framePart('all');
  }
  function focusSelection() {
    framePart(state.selected || 'all');
  }
  function hit(e) {
    if (!hits) return '';
    const rect = canvas.getBoundingClientRect();
    return parts[
      hits[
        Math.floor(((e.clientY - rect.top) * height) / rect.height) * width +
          Math.floor(((e.clientX - rect.left) * width) / rect.width)
      ]
    ];
  }
  const camera = createInspectorCamera(canvas, {
    changed: navigate,
    frame: focusSelection,
    hit,
    pick: onPick,
    navigation,
  });
  const trackpad = document.getElementById('trackpad');
  trackpad.onclick = () => {
    const enabled = trackpad.getAttribute('aria-pressed') !== 'true';
    camera.setTrackpad(enabled);
    trackpad.setAttribute('aria-pressed', enabled);
    if (enabled) canvas.focus({ preventScroll: true });
  };
  new ResizeObserver(draw).observe(canvas);
  resetView();
  function update(changes) {
    if (Object.keys(changes).some((k) => state[k] !== changes[k])) {
      Object.assign(state, changes);
      draw();
    }
  }
  return { update, resetView, focusSelection };
}
