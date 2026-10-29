import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import defaultConfig from '../config/default';

global.CONFIG = defaultConfig;

// Node 25+ has its own Web Storage globals (undefined without --localstorage-file),
// which shadow the jsdom ones. Use the storages of the jsdom window.
for (const name of ['localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, name, {
    value: globalThis.jsdom.window[name],
    configurable: true,
    writable: true,
  });
}

// runs a cleanup after each test case (e.g. clearing jsdom)
afterEach(() => {
  cleanup();
});
