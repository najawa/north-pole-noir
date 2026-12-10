// Minimal browser globals so js/store.js and js/ai.js run under node:test.
class MemoryStorage {
  #m = new Map();
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null; }
  setItem(k, v) { this.#m.set(k, String(v)); }
  removeItem(k) { this.#m.delete(k); }
  clear() { this.#m.clear(); }
}

// Simple cookie jar: writes "name=value; attrs", reads "a=1; b=2".
class CookieDocument {
  #jar = new Map();
  get cookie() { return [...this.#jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  set cookie(str) {
    const [pair, ...attrs] = str.split(';').map((s) => s.trim());
    const i = pair.indexOf('=');
    const name = pair.slice(0, i);
    if (attrs.some((a) => /^max-age=0$/i.test(a))) this.#jar.delete(name);
    else this.#jar.set(name, pair.slice(i + 1));
  }
}

// Node 26 ships getter-based globals (e.g. localStorage); defineProperty overrides them.
export function installBrowserStubs() {
  const define = (name, value) =>
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define('localStorage', new MemoryStorage());
  define('document', new CookieDocument());
  define('window', new EventTarget());
  define('location', { protocol: 'http:' });
}

/** Replace fetch with a scripted queue of { status, body } or Error; returns captured requests. */
export function stubFetch(...responses) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const r = responses.shift();
    if (!r) throw new Error('unexpected extra fetch');
    if (r instanceof Error) throw r;
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  };
  return calls;
}
