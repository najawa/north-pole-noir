// Streaming tests for js/ai.js with a stubbed fetch (no browser, no key, no spend).
// Usage: node tests/stream.mjs
import assert from 'node:assert/strict';

// ---- browser globals that js/store.js touches ----
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};
let cookie = '';
globalThis.document = { get cookie() { return cookie; }, set cookie(v) { cookie = v; } };
globalThis.window = new EventTarget();
globalThis.location = { protocol: 'http:' };

const { chat, readSSE, AIError } = await import('../js/ai.js');

// ---- fetch stub ----
let routes = [];
const requests = [];
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  requests.push({ url, headers: init.headers, body });
  const handler = routes.shift();
  if (!handler) throw new Error(`unexpected fetch ${url}`);
  return handler(body);
};

const enc = new TextEncoder();
// Splits bytes at the given sizes (cycling), so lines, JSON and UTF-8 characters break mid-way.
function chunked(text, sizes) {
  const bytes = enc.encode(text);
  const parts = [];
  for (let i = 0, k = 0; i < bytes.length; k++) {
    const n = sizes[k % sizes.length];
    parts.push(bytes.slice(i, i + n));
    i += n;
  }
  return new ReadableStream({
    pull(ctrl) {
      if (parts.length) ctrl.enqueue(parts.shift());
      else ctrl.close();
    },
  });
}
const sseResponse = (text, sizes) => new Response(chunked(text, sizes), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const jsonResponse = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

function anthropicSSE(events, eol = '\n') {
  return events.map(([event, data]) => `event: ${event}${eol}data: ${JSON.stringify(data)}${eol}${eol}`).join('');
}

const REPLY = '*hums* I was ASLEEP. Honest. 🎄 Ask Nutmeg — not me.\n[NERVES:9]';
const pieces = ['*hums* I was ', 'ASLEEP. Honest. 🎄', ' Ask Nutmeg — not me.', '\n[NERVES:9]'];
const THINK = ['Pepper is guilty; ', 'deflect to Nutmeg.'];
const SIG = ['EqQBCgIYAhIM', 'sig-part-2=='];

function anthropicEvents({ stop = 'end_turn', text = pieces } = {}) {
  return [
    ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 1000, cache_creation_input_tokens: 200, cache_read_input_tokens: 500, output_tokens: 1 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }],
    ['ping', { type: 'ping' }],
    ...THINK.map((t) => ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: t } }]),
    ...SIG.map((s) => ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: s } }]),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } }],
    ...text.map((t) => ['content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t } }]),
    ['content_block_stop', { type: 'content_block_stop', index: 1 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 300 } }],
    ['message_stop', { type: 'message_stop' }],
  ];
}

const results = [];
async function test(name, fn) {
  storage.clear();
  routes = [];
  requests.length = 0;
  try {
    await fn();
    results.push(true);
    console.log(`PASS ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`FAIL ${name} :: ${err.stack}`);
  }
}

function useProvider(provider, model) {
  localStorage.setItem('npn.settings', JSON.stringify({ provider, model: { [provider]: model } }));
  cookie = `npn_${provider}_key=test-key`;
}
const spend = () => JSON.parse(localStorage.getItem('npn.spend') || '{"calls":[]}').calls;
const base = { system: 'You are Pepper', messages: [{ role: 'user', text: 'Where were you?' }], maxTokens: 4000, effort: 'low', purpose: 'interrogate Pepper' };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);

// ---- SSE parser ----
await test('readSSE: CRLF split across chunks, comments, multi-line data, no trailing blank line', async () => {
  const text = ': keep-alive\r\nevent: a\r\ndata: one\r\ndata: two\r\n\r\ndata:three\n\nevent: b\rdata: {"x":"é🎄"}\r\n\r\ndata: tail';
  for (const sizes of [[1], [2, 3], [5, 1, 7], [1000]]) {
    const out = [];
    for await (const ev of readSSE(chunked(text, sizes))) out.push(ev);
    assert.deepEqual(out, [
      { event: 'a', data: 'one\ntwo' },
      { event: 'message', data: 'three' },
      { event: 'b', data: '{"x":"é🎄"}' },
      { event: 'message', data: 'tail' },
    ], `sizes ${sizes}`);
  }
});

// ---- Anthropic streaming ----
for (const [label, sizes, eol] of [['1-byte chunks', [1], '\n'], ['odd chunks + CRLF', [7, 3, 13, 2], '\r\n'], ['one chunk', [1 << 20], '\n']]) {
  await test(`Anthropic stream (${label}): text, raw blocks, usage, cost, onText`, async () => {
    useProvider('anthropic', 'claude-opus-5-5');
    routes.push(() => sseResponse(anthropicSSE(anthropicEvents(), eol), sizes));
    const seen = [];
    const out = await chat({ ...base, onText: (d, full) => seen.push([d, full]) });
    assert.equal(out.text, REPLY);
    assert.deepEqual(out.raw, [
      { type: 'thinking', thinking: THINK.join(''), signature: SIG.join('') },
      { type: 'text', text: REPLY },
    ]);
    assert.deepEqual(seen.map((s) => s[0]), pieces);
    let acc = '';
    for (const [d, full] of seen) assert.equal(full, (acc += d));
    assert.equal(out.model, 'claude-opus-5-5');
    assert.equal(out.provider, 'anthropic');
    assert.equal(out.inTokens, 1200);
    assert.equal(out.cacheRead, 500);
    assert.equal(out.outTokens, 300);
    close(out.cost, (1200 * 4 + 500 * 0.4 + 300 * 20) / 1e6);
    const req = requests[0];
    assert.equal(req.body.stream, true);
    assert.equal(req.body.fallbacks, 'default');
    assert.equal(req.headers['anthropic-version'], '2026-10-21');
    assert.equal(req.headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
    const calls = spend();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].inTokens, 1700);
    assert.equal(calls[0].outTokens, 300);
    assert.equal(calls[0].purpose, 'interrogate Pepper');
  });
}

await test('Anthropic stream: raw replays next turn unchanged', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => sseResponse(anthropicSSE(anthropicEvents()), [4]));
  const first = await chat({ ...base, onText: () => {} });
  routes.push(() => sseResponse(anthropicSSE(anthropicEvents()), [4]));
  await chat({ ...base, messages: [...base.messages, { role: 'assistant', text: first.text, raw: first.raw, provider: 'anthropic' }, { role: 'user', text: 'Liar.' }], onText: () => {} });
  assert.deepEqual(requests[1].body.messages[1].content, first.raw);
});

await test('Anthropic stream: refusal raises the same AIError and billed tokens are recorded', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => sseResponse(anthropicSSE(anthropicEvents({ stop: 'refusal', text: [] })), [9]));
  await assert.rejects(chat({ ...base, onText: () => {} }), (e) => e instanceof AIError && /clammed up \(the model declined\)/.test(e.message));
  assert.equal(spend().length, 1);
  assert.equal(spend()[0].outTokens, 300);
});

await test('Anthropic non-streaming: refusal raises AIError and billed tokens are recorded', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => jsonResponse(200, { model: 'claude-opus-5-5', stop_reason: 'refusal', content: [], usage: { input_tokens: 10, output_tokens: 2 } }));
  await assert.rejects(chat(base), (e) => e instanceof AIError && /declined/.test(e.message));
  assert.equal(spend().length, 1);
  assert.equal(spend()[0].inTokens, 10);
});

await test('Anthropic stream: empty reply raises AIError and spend is still recorded', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => sseResponse(anthropicSSE(anthropicEvents({ text: ['  '] })), [9]));
  await assert.rejects(chat({ ...base, onText: () => {} }), /empty reply/);
  assert.equal(spend().length, 1);
});

await test('Anthropic stream: HTTP 401 raises the same AIError', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => jsonResponse(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }));
  await assert.rejects(chat({ ...base, onText: () => {} }), /rejected the API key \(401\)/);
  assert.equal(spend().length, 0);
});

await test('Anthropic stream: 400 mentioning fallback retries without fallbacks, still streaming', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => jsonResponse(400, { type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: unknown field' } }));
  routes.push(() => sseResponse(anthropicSSE(anthropicEvents()), [11]));
  const out = await chat({ ...base, onText: () => {} });
  assert.equal(out.text, REPLY);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.fallbacks, undefined);
  assert.equal(requests[1].headers['anthropic-beta'], undefined);
  assert.equal(requests[1].body.stream, true);
});

await test('Anthropic stream: mid-stream error event raises AIError', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  const evs = anthropicEvents().slice(0, 9);
  evs.push(['error', { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]);
  routes.push(() => sseResponse(anthropicSSE(evs), [6]));
  await assert.rejects(chat({ ...base, onText: () => {} }), (e) => e instanceof AIError && /overloaded/i.test(e.message));
});

await test('Anthropic stream: truncated stream raises AIError', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => sseResponse(anthropicSSE(anthropicEvents().slice(0, 10)), [6]));
  await assert.rejects(chat({ ...base, onText: () => {} }), /ended early/);
});

await test('Anthropic stream: a throwing onText does not lose the reply', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => sseResponse(anthropicSSE(anthropicEvents()), [5]));
  const origErr = console.error;
  console.error = () => {};
  try {
    const out = await chat({ ...base, onText: () => { throw new Error('ui bug'); } });
    assert.equal(out.text, REPLY);
  } finally {
    console.error = origErr;
  }
});

await test('onText with a JSON (non-SSE) 200 reply: parsed normally, onText fires once', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  const content = [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: REPLY }];
  routes.push(() => jsonResponse(200, { model: 'claude-opus-5-5', stop_reason: 'end_turn', content, usage: { input_tokens: 1200, output_tokens: 600 } }));
  const seen = [];
  const out = await chat({ ...base, onText: (d, full) => seen.push([d, full]) });
  assert.deepEqual(seen, [[REPLY, REPLY]]);
  assert.deepEqual(out.raw, content);
  assert.equal(spend().length, 1);
});

await test('Anthropic without onText: non-streaming request unchanged', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  const content = [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: REPLY }];
  routes.push(() => jsonResponse(200, { model: 'claude-opus-5-5', stop_reason: 'end_turn', content, usage: { input_tokens: 1200, output_tokens: 600 } }));
  const out = await chat(base);
  assert.equal(requests[0].body.stream, undefined);
  assert.deepEqual(out.raw, content);
  assert.equal(out.text, REPLY);
  assert.deepEqual(Object.keys(out).sort(), ['cacheRead', 'cost', 'inTokens', 'model', 'outTokens', 'provider', 'raw', 'text']);
});

// ---- cost math: fallback iterations + price-only models ----
const anthropicJSON = (model, usage) => jsonResponse(200, { model, stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }], usage });

await test('usage.iterations: every billed attempt is summed and priced by its own model', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  const served = { model: 'claude-opus-4-8', input_tokens: 1000, output_tokens: 100 };
  routes.push(() => anthropicJSON('claude-opus-4-8', { ...served, iterations: [{ model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: 0 }, served] }));
  const out = await chat(base);
  close(out.cost, (1000 * 4) / 1e6 + (1000 * 5 + 100 * 25) / 1e6);
  assert.equal(out.inTokens, 2000);
  assert.equal(out.outTokens, 100);
  assert.equal(out.model, 'claude-opus-4-8');
  assert.equal(spend()[0].inTokens, 2000);
  close(spend()[0].cost, out.cost);
  assert.equal('parts' in out, false);
});

await test('usage.iterations without a model are priced at the response model', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => anthropicJSON('claude-sonnet-5-5', { input_tokens: 5, output_tokens: 5, iterations: [{ input_tokens: 1e6, cache_read_input_tokens: 1e6, output_tokens: 0 }, { input_tokens: 0, output_tokens: 1e6 }] }));
  const out = await chat(base);
  close(out.cost, 2 + 0.2 + 10);
  assert.equal(out.cacheRead, 1e6);
});

await test('usage.iterations arriving in a stream message_delta are summed too', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  const evs = anthropicEvents();
  evs[evs.length - 2][1].usage = { output_tokens: 300, iterations: [{ model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: 0 }, { model: 'claude-opus-5', input_tokens: 1000, output_tokens: 300 }] };
  routes.push(() => sseResponse(anthropicSSE(evs), [17]));
  const out = await chat({ ...base, onText: () => {} });
  close(out.cost, (1000 * 4 + 1000 * 5 + 300 * 25) / 1e6);
  assert.equal(out.outTokens, 300);
});

for (const [id, inP, outP] of [['claude-opus-5', 5, 25], ['claude-opus-4-8', 5, 25], ['claude-sonnet-5', 2, 10]]) {
  await test(`price-only model ${id} is priced at $${inP}/$${outP}`, async () => {
    useProvider('anthropic', 'claude-opus-5-5');
    routes.push(() => anthropicJSON(id, { input_tokens: 1e6, output_tokens: 1e6 }));
    close((await chat(base)).cost, inP + outP);
  });
}

await test('truly unknown response model keeps the chosen model price', async () => {
  useProvider('anthropic', 'claude-opus-5-5');
  routes.push(() => anthropicJSON('claude-opus-5-5-20261101', { input_tokens: 1e6, output_tokens: 0 }));
  close((await chat(base)).cost, 4);
});

// ---- OpenAI streaming ----
function openaiSSE(text) {
  const chunk = (delta, extra = {}) => ({ id: 'c1', object: 'chat.completion.chunk', model: 'gpt-6.2-astra', choices: [{ index: 0, delta, finish_reason: null }], ...extra });
  const lines = [
    chunk({ role: 'assistant', content: '' }),
    ...text.map((t) => chunk({ content: t })),
    { ...chunk({}), choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    { id: 'c1', object: 'chat.completion.chunk', model: 'gpt-6.2-astra', choices: [], usage: { prompt_tokens: 1000, completion_tokens: 250, prompt_tokens_details: { cached_tokens: 400 } } },
  ];
  return lines.map((l) => `data: ${JSON.stringify(l)}\n\n`).join('') + 'data: [DONE]\n\n';
}

for (const sizes of [[1], [3, 8, 2]]) {
  await test(`OpenAI stream (chunks ${sizes}): text, usage, cost, onText`, async () => {
    useProvider('openai', 'gpt-6.2-astra');
    routes.push(() => sseResponse(openaiSSE(pieces), sizes));
    const seen = [];
    const out = await chat({ ...base, onText: (d, full) => seen.push([d, full]) });
    assert.equal(out.text, REPLY);
    assert.equal(out.raw, null);
    assert.deepEqual(seen.map((s) => s[0]), pieces);
    assert.equal(seen.at(-1)[1], REPLY);
    assert.equal(out.inTokens, 600);
    assert.equal(out.cacheRead, 400);
    assert.equal(out.outTokens, 250);
    close(out.cost, (600 * 8 + 400 * 0.8 + 250 * 40) / 1e6);
    assert.equal(requests[0].body.stream, true);
    assert.deepEqual(requests[0].body.stream_options, { include_usage: true });
    assert.equal(spend().length, 1);
  });
}

await test('OpenAI stream: HTTP 429 raises the same AIError', async () => {
  useProvider('openai', 'gpt-6.2-astra');
  routes.push(() => jsonResponse(429, { error: { message: 'slow down' } }));
  await assert.rejects(chat({ ...base, onText: () => {} }), /Rate limited \(429\)/);
});

await test('OpenAI stream: missing [DONE] raises AIError', async () => {
  useProvider('openai', 'gpt-6.2-astra');
  routes.push(() => sseResponse(openaiSSE(pieces).replace('data: [DONE]\n\n', ''), [10]));
  await assert.rejects(chat({ ...base, onText: () => {} }), /ended early/);
});

await test('OpenAI without onText: non-streaming request unchanged', async () => {
  useProvider('openai', 'gpt-6.2-astra');
  routes.push(() => jsonResponse(200, { model: 'gpt-6.2-astra', choices: [{ message: { role: 'assistant', content: REPLY } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }));
  const out = await chat(base);
  assert.equal(requests[0].body.stream, undefined);
  assert.equal(requests[0].body.stream_options, undefined);
  assert.equal(out.text, REPLY);
});

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
