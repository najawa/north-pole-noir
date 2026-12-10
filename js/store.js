// Persistence: API keys in cookies (per the brief), settings + spend in localStorage.
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const SETTINGS_KEY = 'npn.settings';
const SPEND_KEY = 'npn.spend';

export const DEFAULT_SETTINGS = Object.freeze({
  provider: 'anthropic',
  model: { anthropic: 'claude-opus-5-5', openai: 'gpt-6.2-astra' },
  custom: { id: '', inPrice: 1, outPrice: 5 },
});

function safeJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked (private mode): the game still works for this session */
  }
}

// ---- cookies ----
// Scope the cookie to the game's own folder (e.g. /north-pole-noir/ on GitHub Pages) so it is not
// sent with requests to other sites that share the same host.
const COOKIE_PATH = (globalThis.location?.pathname || '/').replace(/[^/]*$/, '') || '/';
function cookieName(provider) {
  return `npn_${provider}_key`;
}

export function getKey(provider) {
  const name = cookieName(provider) + '=';
  const hit = document.cookie.split('; ').find((c) => c.startsWith(name));
  return hit ? decodeURIComponent(hit.slice(name.length)) : '';
}

export function setKey(provider, key) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${cookieName(provider)}=${encodeURIComponent(key)}; Max-Age=${COOKIE_MAX_AGE}; Path=${COOKIE_PATH}; SameSite=Strict${secure}`;
  return getKey(provider) === key; // false on file:// where cookies are disabled
}

export function forgetKey(provider) {
  document.cookie = `${cookieName(provider)}=; Max-Age=0; Path=${COOKIE_PATH}; SameSite=Strict`;
}

// ---- settings ----
export function loadSettings() {
  const saved = safeJSON(SETTINGS_KEY, {});
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    model: { ...DEFAULT_SETTINGS.model, ...(saved.model || {}) },
    custom: { ...DEFAULT_SETTINGS.custom, ...(saved.custom || {}) },
  };
}

export function saveSettings(settings) {
  safeWrite(SETTINGS_KEY, settings);
  return settings;
}

// ---- spend ledger ----
export function loadSpend() {
  const s = safeJSON(SPEND_KEY, null);
  return s && Array.isArray(s.calls) ? s : { calls: [] };
}

export function recordSpend(entry) {
  const prev = loadSpend();
  const next = { calls: [...prev.calls, { ...entry, at: Date.now() }].slice(-500) };
  safeWrite(SPEND_KEY, next);
  window.dispatchEvent(new CustomEvent('spend', { detail: next }));
  return next;
}

export function resetSpend() {
  const next = { calls: [] };
  safeWrite(SPEND_KEY, next);
  window.dispatchEvent(new CustomEvent('spend', { detail: next }));
  return next;
}
