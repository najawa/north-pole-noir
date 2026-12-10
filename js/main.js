// Boot: snow, settings dialog, spend HUD, then the game.
import { PROVIDERS, activeModel } from './ai.js';
import { el, money } from './dom.js';
import { initGame, prepareCase } from './game.js';
import { startSnow } from './snow.js';
import { sound } from './sound.js';
import { forgetKey, getKey, loadSettings, loadSpend, resetSpend, saveSettings, setKey } from './store.js';

const $ = (id) => document.getElementById(id);
const snow = startSnow($('snow'));

// ---------- settings ----------
function fillModels(provider, selected) {
  const options = PROVIDERS[provider].models.map((m) => el('option', { value: m.id, text: `${m.name} · $${m.inPrice}/$${m.outPrice} per 1M` }));
  $('model').replaceChildren(...options, el('option', { value: 'custom', text: 'Custom model…' }));
  $('model').value = selected;
  $('customModel').hidden = selected !== 'custom';
}

function openSettings() {
  const s = loadSettings();
  $('provider').value = s.provider;
  $('apiKey').value = getKey(s.provider);
  fillModels(s.provider, s.model[s.provider]);
  $('customId').value = s.custom.id;
  $('customIn').value = s.custom.inPrice;
  $('customOut').value = s.custom.outPrice;
  setKeyVisible(false);
  showSettingsMsg('');
  $('settings').showModal();
  // The key is what the dialog is for, so start there. Touch devices keep the native first-field
  // focus so the on-screen keyboard does not cover the dialog before the player reads it.
  if (matchMedia('(hover: hover)').matches) $('apiKey').focus();
}

function setKeyVisible(show) {
  $('apiKey').type = show ? 'text' : 'password';
  $('toggleKey').setAttribute('aria-pressed', String(show));
}

function showSettingsMsg(text) {
  $('settingsMsg').textContent = text;
  $('settingsMsg').hidden = !text;
}

function refreshProviderLabel() {
  const s = loadSettings();
  const has = !!getKey(s.provider);
  $('providerLabel').textContent = has ? `${PROVIDERS[s.provider].label} · ${activeModel(s).id}` : 'Add API key';
  $('settingsBtn').classList.toggle('needs-key', !has);
}

$('provider').addEventListener('change', () => {
  const s = loadSettings();
  const p = $('provider').value;
  $('apiKey').value = getKey(p);
  fillModels(p, s.model[p]);
});
$('model').addEventListener('change', () => { $('customModel').hidden = $('model').value !== 'custom'; });
$('toggleKey').addEventListener('click', () => setKeyVisible($('apiKey').type === 'password'));
$('apiKey').addEventListener('input', () => showSettingsMsg(''));
$('closeSettings').addEventListener('click', () => $('settings').close());
$('forgetKey').addEventListener('click', () => {
  forgetKey($('provider').value);
  $('apiKey').value = '';
  refreshProviderLabel();
});
$('settingsForm').addEventListener('submit', (e) => {
  const provider = $('provider').value;
  const key = $('apiKey').value.trim();
  const prev = loadSettings();
  saveSettings({
    ...prev,
    provider,
    model: { ...prev.model, [provider]: $('model').value },
    custom: { id: $('customId').value.trim(), inPrice: +$('customIn').value || 0, outPrice: +$('customOut').value || 0 },
  });
  if (key && !setKey(provider, key)) {
    e.preventDefault();
    showSettingsMsg('Cookies are blocked here, so the key cannot be saved. Serve the game over http (see README), not file://.');
    $('apiKey').focus();
    return;
  }
  if (!key) forgetKey(provider);
  refreshProviderLabel();
  prepareCase();
});

// ---------- spend HUD ----------
function renderSpend(spend = loadSpend()) {
  const calls = spend.calls;
  const total = calls.reduce((t, c) => t + c.cost, 0);
  const tokIn = calls.reduce((t, c) => t + c.inTokens, 0);
  const tokOut = calls.reduce((t, c) => t + c.outTokens, 0);
  $('spendTotal').textContent = money(total);
  $('spendBtn').setAttribute('aria-label', `AI spend ${money(total)}`);
  announceSpend(total);
  const hadFocus = $('spendPanel').contains(document.activeElement);

  const byModel = calls.reduce((acc, c) => {
    const row = acc[c.model] || { calls: 0, cost: 0 };
    return { ...acc, [c.model]: { calls: row.calls + 1, cost: row.cost + c.cost } };
  }, {});

  $('spendPanel').replaceChildren(
    el('div', { class: 'spend-total' }, el('span', { text: 'Total spend' }), el('strong', { text: money(total) })),
    el('div', { class: 'spend-stats' },
      el('div', {}, el('b', { text: String(calls.length) }), el('span', { text: 'calls' })),
      el('div', {}, el('b', { text: tokIn.toLocaleString() }), el('span', { text: 'tokens in' })),
      el('div', {}, el('b', { text: tokOut.toLocaleString() }), el('span', { text: 'tokens out' }))),
    el('h4', { text: 'By model' }),
    Object.keys(byModel).length
      ? el('table', {}, Object.entries(byModel).map(([m, r]) => el('tr', {}, el('td', { text: m }), el('td', { text: `${r.calls}×` }), el('td', { text: money(r.cost) }))))
      : el('p', { class: 'fine', text: 'No calls yet.' }),
    el('h4', { text: 'Recent calls' }),
    el('ol', { class: 'recent' }, calls.slice(-8).reverse().map((c) => el('li', {},
      el('span', { text: c.purpose }),
      el('span', { class: 'fine', text: `${c.inTokens}→${c.outTokens} tok` }),
      el('b', { text: money(c.cost) })))),
    el('p', { class: 'fine', text: 'Estimated from token usage × list price. Your provider dashboard is the source of truth.' }),
    el('button', { id: 'resetSpend', type: 'button', class: 'ghost danger small', onclick: () => resetSpend(), text: 'Reset meter' }));
  // Re-rendering replaces the focused Reset button; keep keyboard focus in the panel.
  if (hadFocus) $('resetSpend').focus();

  $('spendBtn').classList.remove('bump');
  void $('spendBtn').offsetWidth;
  if (calls.length) $('spendBtn').classList.add('bump');
}

// Screen readers hear the total at most once per settled burst of calls, and only when the
// rounded cents change, so a long interrogation does not narrate every fraction of a cent.
let announceTimer = 0;
let lastAnnounced = null;
function announceSpend(total) {
  const cents = Math.round(total * 100);
  if (lastAnnounced === null) { lastAnnounced = cents; return; } // page load: nothing new to say
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    if (cents === lastAnnounced) return;
    lastAnnounced = cents;
    $('spendAnnounce').textContent = `AI spend now ${money(total)}`;
  }, 1500);
}

function setSpendOpen(open, { returnFocus = false } = {}) {
  $('spendPanel').hidden = !open;
  $('spendBtn').setAttribute('aria-expanded', String(open));
  if (returnFocus) $('spendBtn').focus();
}

$('spendBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  setSpendOpen($('spendPanel').hidden);
});
document.addEventListener('click', (e) => {
  if (!$('spendPanel').hidden && !e.target.closest('.spend-wrap')) setSpendOpen(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || $('spendPanel').hidden) return;
  const inside = $('spendPanel').closest('.spend-wrap').contains(document.activeElement);
  setSpendOpen(false, { returnFocus: inside || document.activeElement === document.body });
});
// Tabbing past the panel closes it so it never covers the next control.
$('spendPanel').closest('.spend-wrap').addEventListener('focusout', (e) => {
  if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setSpendOpen(false);
});
window.addEventListener('spend', (e) => renderSpend(e.detail));
$('settingsBtn').addEventListener('click', openSettings);

// ---------- sound ----------
function refreshSoundBtn() {
  const muted = sound.isMuted();
  $('soundBtn').textContent = muted ? '🔇' : '🔊';
  $('soundBtn').setAttribute('aria-pressed', String(muted));
  $('soundBtn').setAttribute('aria-label', muted ? 'Turn sound on' : 'Mute sound');
  $('soundBtn').title = muted ? 'Sound off (click to turn on)' : 'Sound on (click to mute)';
}
$('soundBtn').addEventListener('click', () => {
  sound.unlock();
  sound.setMuted(!sound.isMuted());
  if (!sound.isMuted()) {
    sound.ambient(true);
    sound.sfx('click');
  }
  refreshSoundBtn();
});
// Browsers allow audio only after a user gesture: unlock on the first one anywhere.
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => sound.unlock(), { once: true, capture: true }));
refreshSoundBtn();

renderSpend();
refreshProviderLabel();
initGame({
  snow,
  openSettings: () => {
    openSettings();
  },
});
