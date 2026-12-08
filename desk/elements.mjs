export function element(tag, options = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined || value === null) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'value') node.value = value;
    else if (key === 'checked' || key === 'disabled') node[key] = Boolean(value);
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

export function heading(title, level = 2) {
  return element('h' + level, { text: title });
}

export function note(text) {
  return element('p', { className: 'note', text });
}

export function button(label, action, options = {}) {
  return element('button', {
    type: 'button',
    text: label,
    onclick: action,
    ...options,
  });
}

export function routeButton(route, run) {
  return button(route.title, () => run(route.path), {
    className: 'route-link',
    title: route.path,
    'data-route': route.path,
  });
}

export function field(text, control) {
  return element('label', { className: 'field' },
    element('span', { text }),
    control,
  );
}

export function table(columns, rows, caption) {
  const head = element('tr', {}, columns.map(value => element('th', { scope: 'col', text: value })));
  const body = element('tbody');
  for (const values of rows) {
    body.append(element('tr', {}, values.map(value => element('td', {}, value))));
  }
  const node = element('table', {},
    element('caption', { text: caption }),
    element('thead', {}, head),
    body,
  );
  return element('div', { className: 'table-scroll' }, node);
}

export function metrics(rows) {
  return element('dl', { className: 'metrics' }, rows.map(row =>
    element('div', {},
      element('dt', { text: row.label }),
      element('dd', { text: row.value }),
    ),
  ));
}

export function formatBytes(value) {
  if (value < 1024) return value + ' B';
  return (value / 1024).toFixed(1) + ' KiB';
}

export function formatTime(value) {
  return value === null || value === undefined ? '—' : value.toFixed(1) + ' ms';
}

export function form(fields, label, submit, options = {}) {
  return element('form', {
    className: 'controls',
    onsubmit(event) {
      event.preventDefault();
      submit(new FormData(event.currentTarget));
    },
  }, ...fields, element('button', { type: 'submit', text: label, ...options }));
}

export function integerInput(name, value, min, max) {
  return element('input', { name, type: 'number', value, min, max, required: '' });
}

export function panel(...contents) {
  return element('section', { className: 'panel' }, ...contents);
}
