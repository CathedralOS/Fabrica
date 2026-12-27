// Each pre holds a bundled text snapshot. Number lines with CSS so copied
// source stays clean. Only split a file into elements when it is first opened.
function createSourceView(dialog) {
  const title = dialog.querySelector('h2');
  const picker = dialog.querySelector('select');
  const jumps = dialog.querySelector('.source-jumps');
  const files = new Map();
  const prepared = new Set();
  for (const pre of dialog.querySelectorAll('pre[data-file]')) {
    const file = pre.dataset.file;
    files.set(file, pre);
    picker.add(new Option(file, file));
  }

  function show(file, line, active) {
    const pre = files.get(file);
    if (!prepared.has(file)) {
      const lines = pre.textContent.split(/\r\n?|\n/);
      pre.replaceChildren();
      for (const [index, text] of lines.entries()) {
        const span = document.createElement('span');
        span.textContent = text;
        span.dataset.line = index + 1;
        if (index) pre.append('\n');
        pre.append(span);
      }
      prepared.add(file);
    }
    picker.value = file;
    for (const other of files.values()) other.hidden = other !== pre;
    for (const button of jumps.children)
      button.setAttribute('aria-pressed', button === active);
    pre.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const target = line && pre.children[line - 1];
    if (target) target.setAttribute('aria-current', 'location');
    pre.scrollLeft = 0;
    pre.scrollTop = target ? target.offsetTop - (pre.clientHeight - target.offsetHeight) / 2 : 0;
  }

  picker.onchange = () => show(picker.value);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  return (heading = 'Project sources', sites = []) => {
    title.textContent = heading;
    jumps.replaceChildren();
    for (const [label, { file, line }] of sites) {
      const button = document.createElement('button');
      button.textContent = label;
      button.title = file + ':' + line;
      button.onclick = () => show(file, line, button);
      jumps.append(button);
    }
    jumps.hidden = !sites.length;
    dialog.showModal();
    const first = sites[0]?.[1];
    show(first?.file ?? picker.options[0].value, first?.line, jumps.firstChild);
  };
}
