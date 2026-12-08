import { ReadingDesk } from './model.mjs';
import { element, heading, note, button } from './elements.mjs';
import { readerView, catalogueNav } from './reader-view.mjs';
import { stagingView } from './staging-view.mjs';
import { networkView } from './network-view.mjs';
import { releaseView } from './release-view.mjs';
import { issuedView } from './issued-view.mjs';

const mount = document.getElementById('desk');
const views = {
  reader: ['Reading room', readerView],
  staging: ['Child imports', stagingView],
  network: ['Network ledger', networkView],
  release: ['Release desk', releaseView],
  issued: ['Published reading room', issuedView],
};

function renderDesk(desk) {
  if (!desk.reader) {
    mount.replaceChildren(heading('RouteLoom', 1), note(desk.problem || 'Opening the local archive…'));
    return;
  }
  const active = document.activeElement;
  const focus = active?.name || active?.getAttribute('data-tab');
  const run = operation => Promise.resolve().then(operation).catch(error => desk.fail(error));
  const tabs = element('nav', { className: 'tabs', 'aria-label': 'Workbench sections' });
  for (const [key, [label]] of Object.entries(views)) {
    if (key === 'issued' && desk.tab !== key) continue;
    tabs.append(button(label, () => desk.setTab(key), {
      'data-tab': key,
      'aria-current': key === desk.tab ? 'page' : undefined,
    }));
  }
  const header = element('header', {},
    element('div', { className: 'wordmark', text: 'RouteLoom' }),
    element('div', { text: desk.manifest.title }),
  );
  const body = element('main', { className: desk.tab === 'issued' ? 'issued-layout' : '' },
    desk.tab === 'issued' ? null : catalogueNav(desk, run),
    element('div', { className: 'workspace' },
      tabs,
      desk.problem ? element('p', { role: 'alert', text: desk.problem }) : null,
      desk.reader.pending ? note('Opening ' + desk.reader.pending + '…') : null,
      views[desk.tab][1](desk, run),
    ),
  );
  mount.replaceChildren(header, body);
  if (focus) {
    const candidate = [...mount.querySelectorAll('[name], [data-tab]')].find(node =>
      node.name === focus || node.getAttribute('data-tab') === focus,
    );
    candidate?.focus({ preventScroll: true });
  }
}

const desk = new ReadingDesk(window, renderDesk);
window.addEventListener('pagehide', event => {
  if (!event.persisted) desk.dispose();
});
desk.start().catch(error => desk.fail(error));
