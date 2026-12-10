// Game flow: title -> case board -> interrogations -> accusation -> reveal.
import { activeModel, chat } from './ai.js';
import { isDemoMode } from './demo.js';
import { renderShareCard, shareOrDownload } from './share.js';
import { sound } from './sound.js';
import { el } from './dom.js';
import { flash, iris, shake, slam, typewriter, wait } from './fx.js';
import { getKey, loadSettings } from './store.js';
import { CASE_SYSTEM, REVEAL_SYSTEM, caseRequest, parseCase, revealRequest, splitNerves, suspectSystem } from './prompts.js';

const MAX_QUESTIONS = 15;
const LOADING_LINES = [
  'Bribing an informant with gingerbread…',
  'Dusting the cookie jar for fingerprints…',
  'Interrogating a suspicious snowman…',
  'Reviewing sepia security footage…',
  'Asking the reindeer for their alibis…',
];

const app = () => document.getElementById('app');
let state = freshState();
let deps = { snow: null, openSettings: () => {} };

function freshState() {
  return { caseData: null, caseNo: 0, chats: {}, nerves: {}, questionsLeft: MAX_QUESTIONS, busy: false };
}
function update(patch) {
  state = { ...state, ...patch };
}
let viewing = null; // suspect id whose interrogation is on screen
let pendingAsk = null; // { id, q } while a suspect is answering
function mount(...nodes) {
  viewing = null;
  document.body.classList.toggle('spot', nodes.some((n) => n.classList?.contains('interrogation')));
  app().replaceChildren(...nodes);
  window.scrollTo({ top: 0 });
}
function questionsUsed() {
  return MAX_QUESTIONS - state.questionsLeft;
}

export function initGame(d) {
  deps = { ...deps, ...d };
  showTitle();
}

// Case generation takes 30-60s on large models, so prepare the next case in the background
// as soon as a key exists. Only one is ever prepared; it is used by the next "Open a new case".
let prepared = null; // { job: Promise<case>, sig: provider|model|demo }
function settingsSig() {
  const s = loadSettings();
  return `${isDemoMode() ? 'demo' : s.provider}|${activeModel(s).id}`;
}
function canPlay() {
  return isDemoMode() || !!getKey(loadSettings().provider);
}
function generateCase() {
  return chat({ system: CASE_SYSTEM, messages: [{ role: 'user', text: caseRequest() }], maxTokens: 8000, effort: 'low', purpose: 'case file' })
    .then((res) => parseCase(res.text));
}
export function prepareCase() {
  if (!canPlay()) return;
  const sig = settingsSig();
  if (prepared && prepared.sig === sig) return;
  // Settings changed since the last case was prepared: the next game should use the new model.
  const entry = { job: generateCase(), sig };
  prepared = entry;
  entry.job.catch(() => { if (prepared === entry) prepared = null; });
}
function takeCase() {
  const entry = prepared && prepared.sig === settingsSig() ? prepared : null;
  prepared = null;
  return entry ? entry.job : generateCase();
}

// ---------- screens ----------
function showTitle() {
  mount(
    el('section', { class: 'screen title-screen' },
      el('p', { class: 'kicker', text: 'An AI whodunit · December 24th · 11:59 PM' }),
      el('h1', { class: 'mega' }, 'The Great ', el('span', { text: 'North Pole' }), ' Heist'),
      el('p', { class: 'lede', text: 'Something precious has been stolen. Five suspects. Fifteen questions. Every one of them is lying about something.' }),
      el('div', { class: 'cta-row' },
        el('button', { class: 'primary big', onclick: startCase, text: '🔍 Open a new case' }),
        el('button', { class: 'ghost', onclick: () => deps.openSettings(), text: '⚙︎ AI settings' }),
        isDemoMode()
          ? el('a', { class: 'ghost', href: location.pathname, text: '✖ Exit demo mode' })
          : el('a', { class: 'ghost', href: '?demo', text: '🎭 Demo case (no key)' })),
      el('p', { class: 'fine', text: isDemoMode()
        ? 'Demo mode: a hand-written case, no AI calls, no cost.'
        : 'Bring your own Anthropic or OpenAI key. A full game costs about 15 to 20 cents on Opus, a fraction of a cent on Haiku; watch the 💸 meter.' })));
  prepareCase();
}

function showLoading(title) {
  const line = el('p', { class: 'loading-line', text: LOADING_LINES[0] });
  let i = 0;
  const timer = setInterval(() => { line.textContent = LOADING_LINES[++i % LOADING_LINES.length]; }, 1800);
  mount(el('section', { class: 'screen loading' }, el('div', { class: 'spinner', text: '❄' }), el('h2', { text: title }), line));
  return () => clearInterval(timer);
}

function showError(err, retry) {
  mount(el('section', { class: 'screen error' },
    el('h2', { text: '🧯 The case hit a snag' }),
    el('p', { class: 'error-msg', text: err.message || String(err) }),
    el('div', { class: 'cta-row' },
      retry && el('button', { class: 'primary', onclick: retry, text: 'Try again' }),
      el('button', { class: 'ghost', onclick: () => deps.openSettings(), text: '⚙︎ Settings' }),
      el('button', { class: 'ghost', onclick: () => iris(showTitle), text: 'Back to title' }))));
}

async function startCase() {
  if (state.busy) return;
  if (!canPlay()) {
    deps.openSettings();
    return;
  }
  update({ busy: true });
  sound.unlock();
  sound.ambient(true);
  sound.sfx('click');
  let stop = () => {};
  await iris(() => { stop = showLoading('The elves are fabricating a crime…'); });
  try {
    const caseData = await takeCase();
    stop();
    mount();
    state = { ...freshState(), caseData, caseNo: 1000 + Math.floor(Math.random() * 9000) };
    deps.snow?.setTint('255,255,255');
    deps.snow?.blizzard(1800);
    flash('#fff');
    await slam(`CASE #${state.caseNo}`, caseData.caseTitle);
    await iris(() => showBoard(true));
  } catch (err) {
    stop();
    showError(err, startCase);
  } finally {
    update({ busy: false });
  }
}

function nervesBar(id) {
  const n = state.nerves[id] ?? 0;
  return el('div', { class: 'nerves', title: `Nerves ${n}/10` },
    el('span', { class: 'nerves-label', text: `${n >= 8 ? '💦 SWEATING' : n >= 5 ? '😬 rattled' : n >= 3 ? '🙂 uneasy' : '😐 calm'} · ${n}/10` }),
    el('div', { class: 'nerves-track' }, el('div', { class: `nerves-fill ${n >= 8 ? 'hot' : ''}`, style: `width:${n * 10}%` })));
}

function questionChip() {
  return el('div', { class: `q-chip ${state.questionsLeft <= 3 ? 'low' : ''}` }, `❓ ${state.questionsLeft}/${MAX_QUESTIONS} questions left`);
}

function showBoard(firstTime = false) {
  const c = state.caseData;
  const narration = el('p', { class: 'narration' });
  mount(el('section', { class: 'screen board' },
    el('div', { class: 'case-head' },
      el('p', { class: 'kicker', text: `Case #${state.caseNo} · ${c.location} · ${c.timeOfCrime}` }),
      el('h1', { class: 'case-title', text: c.caseTitle }),
      el('p', { class: 'crime', text: c.crime }),
      narration),
    el('div', { class: 'board-grid' },
      el('aside', { class: 'clues paper' },
        el('h3', { text: '📌 Crime scene' }),
        el('ul', {}, c.initialClues.map((clue) => el('li', { text: clue })))),
      el('div', { class: 'suspects' },
        c.suspects.map((s, i) => el('button', { class: 'suspect-card', style: `--i:${i}`, onclick: () => iris(() => showInterrogation(s.id)) },
          el('div', { class: 'mug', text: s.emoji || '🧝' }),
          el('div', { class: 'who' }, el('strong', { text: s.name }), el('span', { text: s.role })),
          el('p', { class: 'look', text: s.look }),
          nervesBar(s.id),
          el('span', { class: 'interrogate', text: `Interrogate → ${(state.chats[s.id] || []).length / 2 | 0} asked` }))))),
    el('div', { class: 'board-foot' },
      questionChip(),
      el('button', { class: 'accuse-btn', onclick: () => iris(showAccuse), text: '⚖️ Make an accusation' }))));
  if (firstTime) typewriter(narration, c.openingNarration || '', 22);
  else narration.textContent = c.openingNarration;
}

function bubble(msg, suspect) {
  return el('div', { class: `bubble ${msg.role}` },
    el('span', { class: 'speaker', text: msg.role === 'user' ? '🕵️ You' : `${suspect.emoji} ${suspect.name}` }),
    el('p', { text: msg.role === 'assistant' ? splitNerves(msg.text).reply : msg.text }));
}

function showInterrogation(id) {
  const c = state.caseData;
  const s = c.suspects.find((x) => x.id === id);
  const log = el('div', { class: 'chat-log' }, (state.chats[id] || []).map((m) => bubble(m, s)));
  const input = el('textarea', { rows: 2, maxlength: 400, placeholder: state.questionsLeft ? `Ask ${s.name} anything…` : 'Out of questions. Time to accuse!', disabled: !state.questionsLeft });
  const sendBtn = el('button', { class: 'primary', text: 'Ask', disabled: !state.questionsLeft });
  const hint = el('p', { class: 'stage', role: 'status' });
  const send = () => {
    if (state.busy && pendingAsk) {
      const who = state.caseData.suspects.find((x) => x.id === pendingAsk.id);
      hint.textContent = `*Waiting for ${who?.name || 'the suspect'} to answer…*`;
      return;
    }
    hint.textContent = '';
    ask(s, input, log, sendBtn);
  };
  sendBtn.addEventListener('click', send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  const quick = [`Where exactly were you at ${c.timeOfCrime}?`, 'What did you see tonight?', 'Who do you think did it?', "Does anyone's story not add up?", "I know you're hiding something."];

  mount(el('section', { class: 'screen interrogation' },
    el('aside', { class: 'profile' },
      el('div', { class: 'mug big', text: s.emoji || '🧝' }),
      el('h2', { text: s.name }),
      el('p', { class: 'role', text: s.role }),
      el('p', { class: 'look', text: s.look }),
      el('div', { id: 'nervesSlot' }, nervesBar(id)),
      questionChip(),
      el('button', { class: 'ghost', onclick: () => iris(() => showBoard()), text: '← Back to the board' })),
    el('div', { class: 'chat' },
      log,
      el('div', { class: 'quick' }, quick.map((q) => el('button', { class: 'chip', disabled: !state.questionsLeft, onclick: () => { if (state.busy) return; input.value = q; send(); }, text: q }))),
      hint,
      el('div', { class: 'composer' }, input, sendBtn))));
  viewing = id;
  if (!state.chats[id]?.length && pendingAsk?.id !== id) {
    log.append(el('p', { class: 'stage', text: `*${s.name} sits under the lamp, ${String(s.personality || 'saying nothing').toLowerCase()}*` }));
  }
  if (pendingAsk?.id === id) {
    log.append(bubble({ role: 'user', text: pendingAsk.q }, s), typingBubble(s));
  }
  log.scrollTop = log.scrollHeight;
  if (matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
}

function typingBubble(s) {
  return el('div', { class: 'bubble assistant typing-dots' }, el('span', { class: 'speaker', text: `${s.emoji} ${s.name}` }), el('p', { text: '…' }));
}

async function ask(s, input, log, sendBtn) {
  const q = input.value.trim();
  if (!q || state.busy || state.questionsLeft <= 0) return;
  update({ busy: true });
  pendingAsk = { id: s.id, q };
  input.value = '';
  sendBtn.disabled = true;
  const userMsg = { role: 'user', text: q };
  const history = [...(state.chats[s.id] || []), userMsg];
  log.append(bubble(userMsg, s));
  const typing = typingBubble(s);
  log.append(typing);
  log.scrollTop = log.scrollHeight;
  const typingP = typing.querySelector('p');
  let streamed = false;
  // Stream the reply into the typing bubble. Hide a half-arrived "[NERVES:..." tag at the tail.
  const onText = (_delta, full) => {
    streamed = true;
    typing.classList.remove('typing-dots');
    typingP.textContent = splitNerves(full.replace(/\[[^\]]*$/, '')).reply;
    if (log.isConnected) log.scrollTop = log.scrollHeight;
  };
  try {
    const res = await chat({ system: suspectSystem(state.caseData, s), messages: history, maxTokens: 1500, effort: 'low', purpose: `interrogate ${s.name}`, onText });
    const reply = { role: 'assistant', text: res.text, raw: res.raw, provider: res.provider };
    const { reply: said, nerves } = splitNerves(res.text);
    const prev = state.nerves[s.id] ?? 0;
    update({
      chats: { ...state.chats, [s.id]: [...history, reply] },
      nerves: nerves == null ? state.nerves : { ...state.nerves, [s.id]: nerves },
      questionsLeft: state.questionsLeft - 1,
    });
    pendingAsk = null;
    if (!log.isConnected) {
      // The player left (or re-opened this suspect) while the reply was on its way.
      if (viewing === s.id) showInterrogation(s.id);
      return;
    }
    let typed = Promise.resolve();
    if (streamed) {
      typing.classList.remove('typing-dots'); // the streamed bubble is the final bubble
      typingP.textContent = said;
    } else {
      typing.remove();
      const node = bubble(reply, s);
      log.append(node);
      typed = typewriter(node.querySelector('p'), said, 14);
    }
    log.scrollTop = log.scrollHeight;
    document.getElementById('nervesSlot')?.replaceChildren(nervesBar(s.id));
    document.querySelectorAll('.q-chip').forEach((chip) => chip.replaceWith(questionChip()));
    if ((nerves ?? 0) >= 8 && prev < 8) {
      flash('rgba(230,57,70,.55)');
      shake();
      sound.sfx('sweat');
    } else if ((nerves ?? 0) > prev + 2) {
      shake('soft');
    }
    await typed;
    log.scrollTop = log.scrollHeight;
    if (state.questionsLeft <= 0 && log.isConnected) {
      await slam('OUT OF QUESTIONS', 'Time to name the thief', { tone: 'red', hold: 1100 });
      await iris(showAccuse);
    }
  } catch (err) {
    pendingAsk = null;
    typing.remove();
    input.value = q;
    log.append(el('p', { class: 'stage error-msg', text: `⚠️ ${err.message}` }));
    if (!log.isConnected && viewing === s.id) showInterrogation(s.id);
  } finally {
    update({ busy: false });
    sendBtn.disabled = state.questionsLeft <= 0;
  }
}

function showAccuse() {
  const c = state.caseData;
  mount(el('section', { class: 'screen accuse' },
    el('p', { class: 'kicker', text: 'There is no going back' }),
    el('h1', { class: 'mega small', text: 'Who stole it?' }),
    el('div', { class: 'lineup' },
      c.suspects.map((s, i) => el('button', { class: 'lineup-card', style: `--i:${i}`, onclick: () => accuse(s.id) },
        el('div', { class: 'mug big', text: s.emoji || '🧝' }),
        el('strong', { text: s.name }),
        el('span', { text: s.role }),
        el('div', { class: 'height-lines' })))),
    el('button', { class: 'ghost', onclick: () => iris(() => showBoard()), text: '← Not yet, keep investigating' })));
}

async function accuse(id) {
  if (state.busy) return;
  update({ busy: true });
  const c = state.caseData;
  const accused = c.suspects.find((s) => s.id === id);
  const right = id === c.culpritId;
  document.querySelectorAll('.accuse button').forEach((b) => { b.disabled = true; });
  sound.sfx('accuse');
  deps.snow?.blizzard(1500, 4);
  await slam("J'ACCUSE!", `${accused.name}, it was YOU!`, { tone: 'red', hold: 1500, boom: false });
  let stop = () => {};
  await iris(() => { stop = showLoading('Santa gathers everyone in the parlor…'); });
  try {
    const res = await chat({ system: REVEAL_SYSTEM, messages: [{ role: 'user', text: revealRequest(c, id, questionsUsed()) }], maxTokens: 2000, effort: 'low', purpose: 'final reveal' });
    stop();
    mount();
    await wait(300);
    flash(right ? '#f4d35e' : '#e63946');
    sound.sfx(right ? 'win' : 'lose');
    if (right) deps.snow?.blizzard(4000, 6);
    else deps.snow?.setTint('255,200,200');
    await slam(right ? 'CASE CLOSED' : 'WRONG ELF', right ? 'Christmas is saved!' : 'The real thief is getting away…', { tone: right ? 'gold' : 'red', hold: 1600, boom: false });
    await iris(() => showResult(right, res.text, id));
  } catch (err) {
    stop();
    showError(err, () => accuse(id));
  } finally {
    update({ busy: false });
  }
}

function shareButton(right, speech, accused, culprit) {
  const c = state.caseData;
  const caseNo = state.caseNo;
  const used = questionsUsed();
  const btn = el('button', { class: 'ghost', text: '📸 Share case file' });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = '📸 Developing…';
    try {
      const first = (String(speech).replace(/\s+/g, ' ').trim().match(/^.*?[.!?](?=\s|$)/) || [String(speech)])[0].trim();
      const quip = first.length > 140 ? `${first.slice(0, 139).trimEnd()}…` : first;
      const blob = await renderShareCard({
        caseNo, caseTitle: c.caseTitle, won: right, questionsUsed: used, maxQuestions: MAX_QUESTIONS,
        culprit: { name: culprit.name, role: culprit.role, emoji: culprit.emoji },
        accused: { name: accused.name, emoji: accused.emoji },
        quip,
      });
      const text = right
        ? `🕵️ I cracked Case #${caseNo} in ${used} questions. North Pole Noir`
        : `🥶 Case #${caseNo} stumped me after ${used} questions. North Pole Noir`;
      const how = await shareOrDownload(blob, `north-pole-noir-case-${caseNo}.png`, text);
      btn.textContent = how === 'shared' ? '✅ Shared' : how === 'downloaded' ? '✅ Saved' : '📸 Share case file';
    } catch {
      btn.textContent = '⚠️ Could not make the image';
    } finally {
      btn.disabled = false;
    }
  });
  return btn;
}

function showResult(right, speech, accusedId) {
  const c = state.caseData;
  const culprit = c.suspects.find((s) => s.id === c.culpritId);
  const accused = c.suspects.find((s) => s.id === accusedId) || culprit;
  const speechNode = el('div', { class: 'speech paper' });
  mount(el('section', { class: `screen result ${right ? 'won' : 'lost'}` },
    el('h1', { class: 'mega small', text: right ? '🎄 Christmas is saved!' : '🥶 The thief escaped' }),
    el('p', { class: 'kicker', text: `${right ? 'Cracked' : 'Accused'} after ${questionsUsed()} of ${MAX_QUESTIONS} questions` }),
    speechNode,
    el('div', { class: 'truth paper' },
      el('h3', { text: '🗂 The truth' }),
      el('p', {}, el('strong', { text: 'Culprit: ' }), `${culprit.emoji} ${culprit.name}, ${culprit.role}`),
      el('p', {}, el('strong', { text: 'Motive: ' }), c.motive),
      el('p', {}, el('strong', { text: 'Method: ' }), c.method),
      el('p', {}, el('strong', { text: 'The slip-up: ' }), c.contradiction)),
    el('div', { class: 'cta-row' },
      el('button', { class: 'primary big', onclick: startCase, text: '🔍 New case' }),
      shareButton(right, speech, accused, culprit),
      el('button', { class: 'ghost', onclick: () => iris(showTitle), text: 'Title screen' }))));
  typewriter(speechNode, speech, 7);
  prepareCase();
}
