// Property rows describe a projection of the selected component. Only
// explicitly supplied commands can change state. Keep controls mounted while
// observations advance so a running simulation never steals keyboard focus.
function createDetails(container, dispatch) {
  const element = (parent, tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };
  container.classList.add('property-view');
  const header = element(container, 'div');
  header.className = 'property-heading';
  element(header, 'strong', 'Details');
  const title = element(header, 'span');
  const body = element(container, 'div');
  body.className = 'property-body';
  const collapsed = new Set();
  let current, refresh;

  function mount(group, field) {
    const row = element(group, 'div');
    const kind = field.kind || 'value';
    row.className = 'property-row property-' + kind;
    const editable = kind === 'choice' || kind === 'toggle';
    if (field.label) {
      const label = element(row, editable ? 'label' : 'span', field.label);
      if (editable) label.htmlFor = field.key;
    }
    const control = element(
      row,
      kind === 'choice' ? 'select' : editable || kind === 'action' ? 'button' : 'span',
    );
    control.id = field.key;
    control.className = 'property-control';
    if (kind === 'toggle') control.setAttribute('role', 'switch');
    if (kind === 'action' || kind === 'toggle') {
      control.onclick = () =>
        dispatch(
          field.command,
          kind === 'toggle' ? control.getAttribute('aria-checked') !== 'true' : undefined,
        );
    }
    if (kind === 'choice') control.onchange = () => dispatch(field.command, control.value);
    return (state, locked) => {
      const value = field.read(state);
      if (kind === 'choice') {
        const options = field.options(state);
        if (
          options.length !== control.length ||
          options.some(
            ([id, name], index) =>
              control.options[index].value !== String(id) || control.options[index].text !== name,
          )
        ) {
          control.replaceChildren(...options.map(([id, name]) => new Option(name, id)));
        }
        if (control.value !== String(value)) control.value = value;
      } else if (kind === 'toggle') {
        control.setAttribute('aria-checked', value);
        control.textContent = value ? field.on : field.off;
      } else {
        if (control.textContent !== String(value)) control.textContent = value;
        row.hidden = kind === 'note' && !value;
      }
      if (editable || kind === 'action') control.disabled = locked;
      if (field.tone) control.dataset.tone = field.tone(state);
    };
  }

  return (component, state, locked = false) => {
    if (component !== current) {
      current = component;
      container.dataset.selection = component.id;
      title.textContent = component.label;
      body.replaceChildren();
      refresh = [];
      for (const { label, fields } of component.groups) {
        const key = component.id + '/' + label;
        const group = element(body, 'details');
        group.open = !collapsed.has(key);
        group.ontoggle = () => (group.open ? collapsed.delete(key) : collapsed.add(key));
        element(group, 'summary', label);
        for (const field of fields) refresh.push(mount(group, field));
      }
      body.scrollTop = 0;
    }
    for (const update of refresh) update(state, locked);
  };
}
