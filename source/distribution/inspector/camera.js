// Perspective camera in a Y-up stage. The view axis points down local -Z.
// Keep a pivot distance so orbit and free navigation share the same pose.
function createInspectorCamera(canvas, { changed, frame, hit, pick }) {
  const { sin, cos, hypot, exp, min, max } = Math;
  let eye, right, up, back, distance, yaw, pitch, focal;
  function orient() {
    const c = cos(yaw),
      s = sin(yaw),
      t = sin(pitch),
      h = cos(pitch);
    right = [c, 0, s];
    up = [-s * t, h, c * t];
    back = [-s * h, -t, c * h];
  }
  function place(center, range, lens) {
    yaw = pitch = 0;
    orient();
    distance = range;
    focal = lens;
    eye = [center[0], center[1], center[2] + range];
  }
  function view(point) {
    const x = point[0] - eye[0],
      y = point[1] - eye[1],
      z = point[2] - eye[2];
    const dot = (axis) => axis[0] * x + axis[1] * y + axis[2] * z;
    return [dot(right), -dot(up), dot(back)];
  }
  function move(x, y, z) {
    for (let i = 0; i < 3; i++) eye[i] += right[i] * x + up[i] * y + back[i] * z;
  }
  function dolly(factor) {
    const next = min(250, max(0.2, distance * factor));
    move(0, 0, next - distance);
    distance = next;
    changed();
  }
  function drag(mode, dx, dy) {
    const speed = distance / focal;
    if (mode === 'dolly') return dolly(exp(dy * 0.01));
    if (mode === 'pan') move(-dx * speed, dy * speed, 0);
    else {
      if (mode === 'orbit') move(0, 0, -distance);
      yaw += dx * (mode === 'orbit' ? -0.008 : 0.0018);
      if (mode !== 'walk') pitch = max(-1.55, min(1.55, pitch + dy * (mode === 'orbit' ? 0.008 : -0.0018)));
      orient();
      if (mode === 'orbit') move(0, 0, distance);
      if (mode === 'walk') {
        eye[0] -= dy * speed * 2 * sin(yaw);
        eye[2] += dy * speed * 2 * cos(yaw);
      }
    }
    changed();
  }

  const pointers = new Map(),
    keys = new Set();
  let mode, moved, animation, previous;
  const active = () =>
    canvas.clientWidth &&
    canvas.clientHeight &&
    !document.hidden &&
    !document.querySelector('dialog[open]') &&
    !document.activeElement?.closest('input,textarea,select,[contenteditable],[role="textbox"]');
  function stop() {
    keys.clear();
    cancelAnimationFrame(animation);
    animation = 0;
  }
  function fly(now) {
    if (mode !== 'look' || !active() || !keys.size) return stop();
    const step = min(0.08, (now - previous) / 1000) * distance * 0.53;
    previous = now;
    const axis = (positive, negative) => Number(keys.has(positive)) - Number(keys.has(negative));
    const x = axis('d', 'a'),
      y = axis('e', 'q'),
      z = axis('s', 'w');
    const amount = step / max(1, hypot(x, y, z));
    move(x * amount, 0, z * amount);
    eye[1] += y * amount;
    changed();
    animation = requestAnimationFrame(fly);
  }
  window.addEventListener('keydown', (e) => {
    if (!active() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (
      key === 'f' &&
      (canvas.matches(':hover, :focus') || document.activeElement?.matches('[role="treeitem"]'))
    ) {
      e.preventDefault();
      if (!e.repeat) frame();
    } else if (mode === 'look' && ['a', 's', 'd', 'w', 'q', 'e'].includes(key)) {
      e.preventDefault();
      keys.add(key);
      if (!animation) {
        previous = performance.now();
        animation = requestAnimationFrame(fly);
      }
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  function cancel() {
    stop();
    mode = null;
    for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
    canvas.style.cursor = 'grab';
  }
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', cancel);
  new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight) cancel();
  }).observe(canvas);

  canvas.tabIndex = 0;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  const separation = () => {
    const [a, b] = pointers.values();
    return max(1, hypot(a.clientX - b.clientX, a.clientY - b.clientY));
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!eye || e.button > 2 || pointers.size >= 2 || (pointers.size && e.pointerType !== 'touch')) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    moved = pointers.size > 1 || e.button !== 0 || e.altKey;
    if (e.pointerType === 'touch') mode = 'orbit';
    else if (e.button === 1) mode = 'pan';
    else if (e.button === 2) mode = e.altKey ? 'dolly' : 'look';
    else mode = e.altKey ? 'orbit' : 'walk';
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (!mode) canvas.style.cursor = hit(e) ? 'pointer' : 'grab';
      return;
    }
    if (pointers.size === 2) {
      const old = separation();
      pointers.set(e.pointerId, e);
      dolly(old / separation());
      return;
    }
    const dx = e.clientX - p.clientX,
      dy = e.clientY - p.clientY;
    if (!moved && hypot(dx, dy) < 4 && e.buttons === 1) return;
    moved = true;
    canvas.style.cursor = 'grabbing';
    pointers.set(e.pointerId, e);
    drag(mode, dx, dy);
  });
  canvas.addEventListener('pointerup', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (pointers.size) return;
    const selected =
      !moved && e.button === 0 && hypot(e.clientX - p.clientX, e.clientY - p.clientY) < 4 && hit(e);
    cancel();
    if (selected) pick(selected);
  });
  for (const event of ['pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, (e) => {
      if (pointers.has(e.pointerId)) cancel();
    });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (eye) dolly(exp(e.deltaY * (e.deltaMode ? 0.035 : 0.0015)));
    },
    { passive: false },
  );
  return { place, view, cancel };
}
