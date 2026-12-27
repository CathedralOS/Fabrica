// Each sheet owns its layout in local pixels. Components supply names and icons.
// Only read/active callbacks observe state. Navigation never issues device commands.
function createSchematic(container, rootComponent, sheets, onSelect) {
  const components = new Map();
  function index(node, parent) {
    components.set(node.id, { ...node, parent });
    for (const child of node.children || []) index(child, node.id);
  }
  index(rootComponent);
  const sheetFor = (id) => Object.hasOwn(sheets, id) && sheets[id];
  const parentOf = (id) => components.get(id)?.parent;
  const scopeFor = (id) => {
    while (id && !sheetFor(id)) id = parentOf(id);
    return id || rootComponent.id;
  };

  container.classList.add('schematic');
  container.innerHTML = `
    <div class="sheet-path" role="navigation" aria-label="Schematic path"></div>
    <div class="sheet-scroll"><div class="sheet-page"></div></div>`;
  const path = container.firstElementChild;
  const viewport = container.lastElementChild;
  const page = viewport.firstElementChild;
  const bindings = [];
  let state, selected, scope;
  function add(parent, tag, attr = {}, text) {
    const el =
      tag === 'svg' || parent instanceof SVGElement
        ? document.createElementNS('http://www.w3.org/2000/svg', tag)
        : document.createElement(tag);
    if (tag === 'button') el.type = 'button';
    for (const [key, value] of Object.entries(attr)) el.setAttribute(key, value);
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  }
  function icon(parent, d) {
    const svg = add(parent, 'svg', { viewBox: '0 0 24 24', 'aria-hidden': true });
    add(svg, 'path', { d });
  }
  function place(el, { x, y, w }) {
    Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px' });
  }
  function clearTrace() {
    for (const { el } of bindings) el.classList.remove('traced');
  }
  function open(id) {
    clearTrace();
    show(id);
    path.lastElementChild.focus({ preventScroll: true });
    onSelect(id);
  }
  function block(spec) {
    const { id } = spec;
    const node = components.get(id);
    const box = add(page, 'div', { class: 'sheet-block' });
    place(box, spec);
    const button = add(box, 'button', { 'data-part': id });
    const title = add(button, 'span');
    if (node.icon) icon(title, node.icon);
    add(title, 'span', {}, node.label);
    const value = add(button, 'span');
    button.onclick = () => {
      clearTrace();
      onSelect(id);
    };
    if (sheetFor(id)) {
      button.ondblclick = () => open(id);
      const label = 'Open ' + node.label + ' schematic';
      const drill = add(box, 'button', { 'data-open': id, 'aria-label': label, title: label });
      icon(drill, 'M13 4h7v7M20 4 9 15M10 5H4v15h15v-6');
      drill.onclick = () => open(id);
    }
    bindings.push({ spec, el: button, value });
  }
  function port(spec) {
    const instance = scope;
    const target = scopeFor(parentOf(scope));
    const button = add(page, 'button', {
      'data-port': spec.id,
      title: 'Trace ' + spec.label + ' in ' + components.get(target).label,
    });
    place(button, spec);
    icon(button, 'M10 5 4 11l6 6M5 11h10a5 5 0 0 1 5 5v3');
    add(button, 'span', {}, spec.label);
    const value = add(button, 'span');
    button.onclick = () => {
      show(target);
      onSelect(instance);
      const source = bindings.find(({ el }) => el.dataset.part === instance);
      (source?.el || path.lastElementChild).focus();
      for (const { spec: route, el } of bindings) {
        if (route.points && spec.net && route.net === spec.net) el.classList.add('traced');
      }
    };
    bindings.push({ spec, el: button, value });
  }
  function wire(svg, spec) {
    const { points, label, dot } = spec;
    const g = add(svg, 'g');
    if (spec.net) g.dataset.net = spec.net;
    add(g, 'polyline', { points: points.join(' ') });
    const [x, y] = points.at(-1),
      [u, v] = points.at(-2);
    const angle = (Math.atan2(y - v, x - u) * 180) / Math.PI;
    add(g, 'path', { d: 'M0 0L-9 5V-5Z', transform: `translate(${x} ${y}) rotate(${angle})` });
    if (dot) add(g, 'circle', { cx: dot[0], cy: dot[1], r: 4 });
    if (label) add(g, 'text', { x: label[1], y: label[2] }, label[0]);
    bindings.push({ spec, el: g });
  }
  function resize() {
    if (!scope || !viewport.clientWidth) return;
    const { width, height } = sheets[scope];
    page.style.zoom = Math.max(
      0.85,
      Math.min(1.25, viewport.clientWidth / width, viewport.clientHeight / height),
    );
  }
  function show(id) {
    if (id === scope) return;
    container.dataset.scope = scope = id;
    const sheet = sheets[id];
    bindings.length = 0;
    path.replaceChildren();
    page.replaceChildren();
    const ancestors = [];
    for (let key = id; key; key = parentOf(key)) if (sheetFor(key)) ancestors.unshift(key);
    for (const key of ancestors) {
      if (path.childElementCount) icon(path, 'M9 5l7 7-7 7');
      const button = add(path, 'button', { 'data-crumb': key }, components.get(key).label);
      if (key === id) button.setAttribute('aria-current', 'page');
      button.onclick = () => open(key);
    }
    page.style.width = sheet.width + 'px';
    page.style.height = sheet.height + 'px';
    const svg = add(page, 'svg', {
      width: sheet.width,
      height: sheet.height,
      role: 'img',
      'aria-label': sheet.description,
    });
    for (const route of sheet.wires) wire(svg, route);
    for (const spec of sheet.blocks) block(spec);
    for (const spec of sheet.ports || []) port(spec);
    resize();
    viewport.scrollTo(0, 0);
    if (state) update(selected, state);
  }
  function reveal(id) {
    clearTrace();
    show(scopeFor(id));
    resize();
    const block = bindings.find(({ spec }) => spec.id === id)?.el;
    if (!block) return;
    const rect = block.getBoundingClientRect(),
      frame = viewport.getBoundingClientRect();
    if (rect.left < frame.left || rect.right > frame.right)
      viewport.scrollLeft += (rect.left + rect.right - frame.left - frame.right) / 2;
    if (rect.top < frame.top || rect.bottom > frame.bottom)
      viewport.scrollTop += (rect.top + rect.bottom - frame.top - frame.bottom) / 2;
  }
  function update(selectedId, observation) {
    state = observation;
    selected = selectedId;
    for (const { spec, el, value } of bindings) {
      if (el.dataset.part) el.setAttribute('aria-pressed', spec.id === selected);
      el.classList.toggle('energized', !!spec.active?.(state));
      if (value) value.textContent = spec.read(state);
    }
  }
  new ResizeObserver(resize).observe(viewport);
  show(rootComponent.id);
  return { reveal, update };
}
