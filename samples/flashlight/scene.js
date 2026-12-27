// Wasm display adapter. Omega returns the visible part ID and RGB together.
function createScene(wasm, canvas, onPick, navigation) {
  const ctx = canvas.getContext('2d');
  const parts = ['', 'housing', 'cellA', 'cellB', 'contacts', 'controller', 'switch', 'led'];
  const state = {};
  let pose = [0, 0, 0, 0, 0, 0, 1, 1];
  let image, hits, request, settle, focus = 0, moving = false;
  const part = () => Math.max(0, parts.indexOf(state.selected));
  const flags = () => wasm.flags(state.cellA, state.cellB, state.switchOn, state.lit, state.xray, state.exploded);
  function send(mode, a = 0, b = 0, c = 0, d = 0, e = 0, f = 0) {
    if (!image || (mode === 8 && pose[6] === 1)) return;
    const args = [mode, canvas.clientWidth, canvas.clientHeight, focus, flags(), ...pose, a, b, c, d, e, f];
    pose = pose.map((_, field) => wasm.camera_field(field, ...args));
    if (!mode || (mode === 7 && c)) return;
    focus = null;
    moving = true;
    clearTimeout(settle);
    settle = setTimeout(() => { moving = false; draw(); }, 130);
    draw();
  }
  function draw() {
    if (!request) request = requestAnimationFrame(present);
  }
  function present() {
    request = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio, Math.sqrt((moving ? 64000 : 390000) / (w * h)));
    const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
    if (!image || width !== image.width || height !== image.height) {
      canvas.width = width;
      canvas.height = height;
      image = ctx.createImageData(width, height);
      hits = new Uint8Array(width * height);
    }
    if (focus !== null) send(0);
    const rays = Array.from({ length: 13 }, (_, i) => wasm.ray_field(i, width, height, ...pose));
    const pixels = image.data, mask = flags(), selection = part();
    const [ex, ey, ez, rx, ry, rz, ux, uy, uz, bx, by, bz, focal] = rays;
    const sample = wasm.pixel;
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        const word = sample(x, y, width, height, mask, selection, ex, ey, ez, rx, ry, rz, ux, uy, uz, bx, by, bz, focal);
        hits[i] = word >>> 24;
        pixels[4*i] = (word >>> 16) & 255;
        pixels[4*i+1] = (word >>> 8) & 255;
        pixels[4*i+2] = word & 255;
        pixels[4*i+3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  function hit(event) {
    if (!image) return '';
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((event.clientX - rect.left) * image.width / rect.width);
    const y = Math.floor((event.clientY - rect.top) * image.height / rect.height);
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return '';
    return parts[hits[y * image.width + x]];
  }
  function framePart(id) {
    camera.cancel();
    clearTimeout(settle);
    moving = false;
    focus = id;
    draw();
  }
  const resetView = () => framePart(0);
  const focusSelection = () => framePart(part());
  const camera = createInspectorCamera(canvas, {
    send, hit, navigation, pick: onPick, frame: focusSelection, ready: () => !!image, speed: () => pose[7],
  });
  const trackpad = document.getElementById('trackpad');
  trackpad.onclick = () => {
    const enabled = trackpad.getAttribute('aria-pressed') !== 'true';
    camera.setTrackpad(enabled);
    trackpad.setAttribute('aria-pressed', enabled);
    if (enabled) canvas.focus({ preventScroll: true });
  };
  new ResizeObserver(draw).observe(canvas);
  function update(changes) {
    if (Object.keys(changes).some((k) => state[k] !== changes[k])) {
      Object.assign(state, changes);
      draw();
    }
  }
  return { update, resetView, focusSelection };
}
