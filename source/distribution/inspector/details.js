// Property rows describe a projection of the selected component. Only
// explicitly supplied commands can change state. Keep controls mounted while
// observations advance so a running simulation never steals keyboard focus.
function createDetails(container, dispatch, openSource) {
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
  const targets = new Map();

  function mount(group, field) {
    const row = element(group, 'div');
    const kind = field.kind || 'value';
    row.className = 'property-row property-' + kind;
    const editable = kind === 'choice' || kind === 'toggle';
    const linked = field.property && openSource;
    if (linked) {
      const button = element(row, 'button', field.label);
      button.type = 'button';
      button.className = 'property-source';
      button.title = 'Show source for ' + field.label;
      button.setAttribute('aria-label', button.title);
      button.onclick = () => openSource(field.property);
    } else if (field.label) {
      const label = element(row, editable ? 'label' : 'span', field.label);
      if (editable) label.htmlFor = field.key;
    }
    const control = element(
      row,
      kind === 'choice' ? 'select' : editable || kind === 'action' ? 'button' : 'span',
    );
    control.id = field.key;
    if (field.property) targets.set(field.property, { group, control });
    if (editable && linked) control.setAttribute('aria-label', field.label);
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
    let follow, destination;
    if (kind === 'note' && field.link) {
      follow = element(row, 'button');
      follow.type = 'button';
      follow.className = 'property-link';
      follow.onclick = () => dispatch(field.command, destination);
    }
    return (state, locked) => {
      const value = field.read(state);
      if (follow) {
        const link = field.link(state);
        follow.hidden = !link;
        follow.disabled = locked;
        destination = link?.destination;
        const caption = link?.caption ?? '';
        if (follow.textContent !== caption) follow.textContent = caption;
      }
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

  return (component, state, locked = false, reveal) => {
    if (component !== current) {
      current = component;
      container.dataset.selection = component.id;
      title.textContent = component.label;
      body.replaceChildren();
      refresh = [];
      targets.clear();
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
    const target = targets.get(reveal);
    if (target) {
      target.group.open = true;
      target.control.scrollIntoView({ block: 'nearest' });
    }
  };
}
