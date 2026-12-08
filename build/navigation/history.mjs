import { pathFromAddress, routeAddress } from '../catalog/paths.mjs';

export class AddressHistory {
  constructor(window, onRestore, onError) {
    this.window = window;
    this.onRestore = onRestore;
    this.onError = onError;
    this.sequence = 0;
    this.listener = () => {
      try {
        const path = this.read();
        Promise.resolve(this.onRestore(path)).catch(this.onError);
      } catch (error) {
        this.onError(error);
      }
    };
    window.addEventListener('popstate', this.listener);
  }

  read() {
    return pathFromAddress(this.window.location.href);
  }

  write(path, mode) {
    if (mode === 'restore') return;
    const url = routeAddress(this.window.location.href, path);
    const history = this.window.history;
    const state = {
      routeLoom: true,
      serial: ++this.sequence,
      path,
    };
    if (mode === 'replace' || url === this.window.location.href) {
      history.replaceState(state, '', url);
    } else {
      history.pushState(state, '', url);
    }
  }

  dispose() {
    this.window.removeEventListener('popstate', this.listener);
  }
}
