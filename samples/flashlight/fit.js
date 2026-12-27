// The section and the manufacturing file use the same axial profiles in mm.
function setupFit(button, evaluate, print3mf) {
  const dialog = document.createElement('dialog');
  dialog.id = 'fitDialog';
  dialog.setAttribute('aria-labelledby', 'fitTitle');
  dialog.innerHTML = `
    <div class="fitHead">
      <h2 id="fitTitle">Housing fit</h2>
      <span id="fitStatus" role="status"></span>
      <button id="fitClose" aria-label="Close housing fit" title="Close (Esc)">
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>
    <div class="fitDrawing">
      <div class="fitLegend">
        <span>Barrel</span><span>Cap</span><span><b>AA envelope</b><i id="fitSize"></i></span>
        <small>Axial section · mm</small>
      </div>
      <svg id="fitSection" role="img"></svg>
    </div>
    <div class="fitBody">
      <div class="fitControls">
        <div class="fitSetting">
          <label for="fitGap">Cap radial clearance</label>
          <div><input id="fitGap" type="number" min="0" max="600" step="50" value="400" required
            aria-describedby="fitHint" aria-label="Cap radial clearance in micrometres"><span>µm</span></div>
        </div>
        <input id="fitRange" type="range" min="0" max="600" step="50" value="400" aria-label="Adjust cap clearance in micrometres">
        <div class="fitTicks" aria-hidden="true"><span>0</span><span>200</span><span>400</span><span>600</span></div>
        <p id="fitHint"></p>
        <p id="fitAssumptions"></p>
      </div>
      <table aria-label="Worst-case fit checks in millimetres">
        <thead><tr><th>Fit checks · mm</th><th>Worst case</th><th>Minimum</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="fitFoot">
      <div><strong>Unmeasured fit prototype</strong>
        <p>Print the barrel and cap for fit checks only. Do not power this assembly.</p></div>
      <button id="fitDownload" disabled>
        <svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 16v4h16v-4"/></svg>
        Download 3MF
      </button>
    </div>`;
  document.body.append(dialog);
  const find = (id) => dialog.querySelector('#' + id);
  const section = find('fitSection');
  const gap = find('fitGap');
  const range = find('fitRange');
  const download = find('fitDownload');
  const status = find('fitStatus');
  const hint = find('fitHint');
  const rows = dialog.querySelector('tbody');
  const fixed = (value) => value.toFixed(2);
  const nominal = (value) => String(Number(value.toFixed(2)));
  let model;

  function draw() {
    if (!dialog.open || !model) return;
    const barrel = model.parts[0].profile;
    const cap = model.parts[1].profile;
    // z=0 is the outer face of each part. Mirror the cap about its seat.
    const rim = barrel[3][0];
    const front = barrel[5][0];
    const length = rim + cap[3][0];
    const width = section.clientWidth;
    if (!width) return;
    const narrow = width < 520;
    const margin = narrow ? 35 : 52;
    const scale = (width - 2 * margin) / length;
    const center = Math.ceil(cap[1][1] * scale) + 50;
    const x = (z) => margin + z * scale;
    const y = (r) => center - r * scale;
    const points = (profile, side, rear) =>
      profile.map(([z, r]) => x(rear ? length - z : z) + ',' + y(side * r)).join(' ');
    const line = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}"/>`;
    const text = (x, y, label) => `<text x="${x}" y="${y}">${label}</text>`;
    function dim(a, b, height, baseline, label) {
      const sign = Math.sign(height - baseline);
      return (
        line(a, baseline, a, height + sign * 6) +
        line(b, baseline, b, height + sign * 6) +
        `<path class="fitMeasure" d="M${a} ${height} H${b}"/>` +
        text((a + b) / 2, height, label)
      );
    }
    function diameter(x0, radius, offset) {
      const half = radius * scale;
      return (
        `<g transform="translate(${x0} ${center}) rotate(-90)">` +
        dim(-half, half, offset, 0, 'Ø' + nominal(radius * 2)) +
        '</g>'
      );
    }
    const size = 'AA Ø' + nominal(2 * model.radius) + ' × ' + nominal(model.length);
    find('fitSize').textContent = size + ' mm';
    find('fitAssumptions').textContent =
      'Allow ' +
      nominal(model.contacts) +
      ' mm total for contacts. Checks include ' +
      fixed(model.surfaceError) +
      ' mm variation per surface and a ' +
      fixed(model.chordError) +
      ' mm chord allowance on curved fits.';
    function cell(z) {
      const mid = x(z + model.length / 2);
      return `<g class="fitCell">
        <rect x="${x(z)}" y="${y(model.radius)}" width="${model.length * scale}" height="${2 * model.radius * scale}" rx="2"/>
        ${text(mid, center, narrow ? 'AA' : size)}
        ${text(x(z + 4), center, '+')}${text(x(z + model.length - 4), center, '−')}
      </g>`;
    }
    const cells = (front + rim - 2 * model.length) / 2;
    section.setAttribute('viewBox', '0 0 ' + width + ' ' + 2 * center);
    section.setAttribute(
      'aria-label',
      'Axial section, ' +
        nominal(length) +
        ' mm overall. Two ' +
        size +
        ' mm envelopes, between stops ' +
        nominal(rim - front) +
        ' mm apart.',
    );
    section.innerHTML = `
      <defs>
        <marker id="fitArrow" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto-start-reverse">
          <path d="M8 3L0 0V6Z" fill="#8d9eb3" stroke="none"/>
        </marker>
        <pattern id="fitBarrel" width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" fill="#204345"/><path d="M0 7L7 0" stroke="#5dcec5"/>
        </pattern>
        <pattern id="fitCap" width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" fill="#67452b"/><path d="M0 0L7 7" stroke="#ffb353"/>
        </pattern>
      </defs>
      <path class="fitAxis" d="M8 ${center}H${width - 8}"/>
      ${cell(cells)}${cell(cells + model.length)}
      ${[1, -1]
        .map(
          (side) => `
        <polygon fill="url(#fitBarrel)" stroke="#77dfd3" points="${points(barrel, side, false)}"/>
        <polygon fill="url(#fitCap)" stroke="#ffb353" points="${points(cap, side, true)}"/>`,
        )
        .join('')}
      <g class="fitDims">
        ${dim(x(0), x(length), 18, y(cap[1][1]) - 4, nominal(length) + ' overall')}
        ${dim(x(front), x(rim), 2 * center - 18, y(-barrel[5][1]) + 3, nominal(rim - front) + ' between stops')}
        ${diameter(x(0) - 3, barrel[0][1], narrow ? -19 : -28)}
        ${diameter(x(length) + 3, cap[0][1], narrow ? 19 : 28)}
      </g>`;
  }

  function refresh() {
    download.disabled = true;
    const valid = gap.validity.valid && Number.isInteger(gap.valueAsNumber);
    gap.setAttribute('aria-invalid', !valid);
    if (valid) {
      range.value = gap.value;
      model = evaluate(gap.valueAsNumber);
    }
    const ok = valid && model.ok;
    download.disabled = !ok;
    status.classList.toggle('failed', !ok);
    status.textContent = !valid ? 'Invalid input' : ok ? 'Fit passes' : 'Fit fails';
    hint.textContent = valid
      ? 'Barrel Ø' +
        fixed(model.parts[0].profile[3][1] * 2) +
        ' · Cap bore Ø' +
        fixed(model.parts[1].profile[2][1] * 2) +
        ' mm'
      : 'Enter 0 to 600 µm in steps of 50. Drawing shows the last valid setting.';
    const checks = [
      ['Cap clearance', 'joint', model.minGap],
      ['Cell clearance', 'cell', model.minGap],
      ['Axial clearance', 'stack', model.minGap],
      ['Wall thickness', 'wall', model.minWall],
    ];
    rows.innerHTML = checks
      .map(([name, key, limit]) => {
        const value = valid ? model[key] : 0;
        const pass = value >= limit;
        const prefix = key !== 'wall' && value > 0 ? '+' : '';
        return `<tr class="${valid && !pass ? 'failed' : ''}">
        <th scope="row"><span aria-label="${pass ? 'Pass' : 'Fail'}">${!valid ? '·' : pass ? '✓' : '×'}</span>${name}</th>
        <td>${valid ? prefix + fixed(value) : '—'}</td><td>${fixed(limit)}</td></tr>`;
      })
      .join('');
    draw();
  }
  range.oninput = () => {
    gap.value = range.value;
    refresh();
  };
  gap.oninput = refresh;
  find('fitClose').onclick = () => dialog.close();
  button.onclick = () => {
    dialog.showModal();
    refresh();
  };
  new ResizeObserver(draw).observe(dialog);
  download.onclick = () => {
    refresh();
    if (download.disabled) return;
    const blob = new Blob([print3mf(model.parts)], { type: 'model/3mf' });
    const link = document.createElement('a');
    link.download = 'flashlight.3mf';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}
