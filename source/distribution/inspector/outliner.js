// One persistent tree item per component. Search temporarily opens matching paths.
function createOutliner(container, roots, onSelect) {
  const svg = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
  container.classList.add('outliner');
  container.innerHTML = `
    <div class="tree-heading">
      ${svg('M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4')}
      Outliner
      <button type="button" aria-label="Collapse all" title="Collapse all">
        ${svg('M5 4l7 6 7-6M5 20l7-6 7 6')}
      </button>
    </div>
    <div class="tree-search">
      ${svg('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6')}
      <input placeholder="Search components" aria-label="Search components" autocomplete="off" spellcheck="false">
      <button type="button" aria-label="Clear search" title="Clear search" hidden>${svg('M6 6l12 12M18 6 6 18')}</button>
    </div>
    <div role="tree" aria-label="Outliner"></div>
    <div role="status" hidden>No matching components</div>`;
  const tree = container.querySelector('[role=tree]');
  const search = container.querySelector('input');
  const [collapse, clear] = container.querySelectorAll('button');
  const empty = container.querySelector('[role=status]');
  const items = new Map();
  const collapsed = new Set();
  const filtered = new Set();
  let query = '',
    selected,
    cursor;
  const closed = () => (query ? filtered : collapsed);

  function build(node, parent) {
    const element = document.createElement('div');
    element.dataset.node = node.id;
    element.setAttribute('role', 'treeitem');
    element.setAttribute('aria-label', node.label);
    element.setAttribute('aria-selected', 'false');
    element.tabIndex = -1;
    const item = { node, element, parent, level: parent ? parent.level + 1 : 0 };
    items.set(node.id, item);
    element.style.setProperty('--depth', item.level);
    (parent?.group || tree).append(element);
    const row = document.createElement('div');
    row.className = 'tree-line';
    row.innerHTML = `<span aria-hidden="true">${svg('M9 5l7 7-7 7')}</span>${svg('M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10')}`;
    if (node.icon) row.lastElementChild.firstChild.setAttribute('d', node.icon);
    const label = document.createElement('span');
    label.textContent = label.title = node.label;
    row.append(label);
    element.append(row);
    if (node.children?.length) {
      item.group = document.createElement('div');
      item.group.setAttribute('role', 'group');
      element.append(item.group);
      item.children = node.children.map((child) => build(child, item));
    }
    row.onclick = (event) => {
      if (item.group && row.firstChild.contains(event.target)) toggle(item);
      else choose(item);
    };
    return item;
  }
  const top = roots.map((node) => build(node));

  function update() {
    function visit(item) {
      let match = item.node.label.toLowerCase().includes(query);
      if (item.group) {
        for (const child of item.children) if (visit(child)) match = true;
        const expanded = !closed().has(item);
        item.element.setAttribute('aria-expanded', expanded);
        item.group.hidden = !expanded;
      }
      item.element.hidden = !match;
      return match;
    }
    for (const item of top) visit(item);
    clear.hidden = !search.value;
    const first = top.find((item) => !item.element.hidden);
    empty.hidden = !!first;
    tree.hidden = !first;
    const visible = (item) => item && !item.element.closest('[hidden]');
    if (!visible(cursor)) point(visible(selected) ? selected : first);
  }
  function point(item, focus = false) {
    if (cursor) cursor.element.tabIndex = -1;
    cursor = item;
    if (!item) return;
    item.element.tabIndex = 0;
    if (focus) {
      item.element.focus({ preventScroll: true });
      reveal(item);
    }
  }
  function reveal(item) {
    // Scroll only this pane, never the whole document.
    const box = item.element.firstChild.getBoundingClientRect();
    const pane = tree.getBoundingClientRect();
    if (box.top < pane.top) tree.scrollTop += box.top - pane.top;
    else if (box.bottom > pane.bottom) tree.scrollTop += box.bottom - pane.bottom;
  }
  function toggle(item) {
    if (!closed().delete(item)) closed().add(item);
    update();
    point(item, true);
  }
  function filter() {
    query = search.value.trim().toLowerCase();
    filtered.clear();
    update();
  }
  function select(id) {
    const item = items.get(id);
    if (selected === item) return;
    selected?.element.setAttribute('aria-selected', 'false');
    selected = item;
    if (!item) return;
    item.element.setAttribute('aria-selected', 'true');
    if (query && item.element.hidden) {
      search.value = '';
      filter();
    }
    for (let parent = item.parent; parent; parent = parent.parent) closed().delete(parent);
    update();
    point(item, tree.contains(document.activeElement));
    reveal(item);
  }
  function choose(item) {
    select(item.node.id);
    point(item, true);
    onSelect(item.node.id);
  }
  collapse.onclick = () => {
    for (const item of items.values()) if (item.group) closed().add(item);
    update();
  };
  search.oninput = filter;
  clear.onclick = () => {
    search.value = '';
    filter();
    search.focus();
  };
  search.onkeydown = (event) => {
    if (event.key === 'Escape' && search.value) clear.click();
    else if (event.key === 'ArrowDown' && cursor) point(cursor, true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  tree.onkeydown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const item = items.get(event.target.dataset.node);
    if (!item) return;
    const visible = [...items.values()].filter((entry) => !entry.element.closest('[hidden]'));
    const at = visible.indexOf(item);
    switch (event.key) {
      case 'Home':
        point(visible[0], true);
        break;
      case 'End':
        point(visible.at(-1), true);
        break;
      case 'ArrowDown':
        point(visible[at + 1] || item, true);
        break;
      case 'ArrowUp':
        point(visible[at - 1] || item, true);
        break;
      case 'ArrowRight':
        if (item.group && closed().has(item)) toggle(item);
        else if (item.group) point(item.children.find((child) => !child.element.hidden) || item, true);
        break;
      case 'ArrowLeft':
        if (item.group && !closed().has(item)) toggle(item);
        else if (item.parent) point(item.parent, true);
        break;
      case 'Enter':
      case ' ':
        choose(item);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  update();
  return { select };
}
