// Provider-neutral chat call with spend tracking. Raw fetch: this is a no-build static SPA.
import { demoChat, isDemoMode } from './demo.js';
import { getKey, loadSettings, recordSpend } from './store.js';

// Prices: USD per 1M tokens. Anthropic from the Claude API skill table (cached 2026-11-03);
// OpenAI from developers.openai.com/api/docs/pricing (fetched 2026-12-09).
export const PROVIDERS = Object.freeze({
  anthropic: {
    label: 'Claude',
    models: [
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', inPrice: 4, outPrice: 20 },
      { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', inPrice: 2, outPrice: 10 },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5 (cheap + fast)', inPrice: 0.1, outPrice: 0.5 },
      { id: 'claude-fable-5-2', name: 'Claude Fable 5.2 (most capable)', inPrice: 8, outPrice: 40 },
    ],
  },
  openai: {
    label: 'OpenAI',
    models: [
      { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', inPrice: 8, outPrice: 40 },
      { id: 'gpt-6-luna', name: 'GPT-6 Luna (cheap)', inPrice: 0.1, outPrice: 0.5 },
      { id: 'gpt-5-nano', name: 'GPT-5 nano (cheapest)', inPrice: 0.05, outPrice: 0.4 },
    ],
  },
});

const ANTHROPIC_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2']);

export class AIError extends Error {}

export function activeModel(settings = loadSettings()) {
  const id = settings.model[settings.provider];
  if (id === 'custom') {
    return { id: settings.custom.id, inPrice: +settings.custom.inPrice || 0, outPrice: +settings.custom.outPrice || 0 };
  }
  return PROVIDERS[settings.provider].models.find((m) => m.id === id) || PROVIDERS[settings.provider].models[0];
}

// Price-only entries: models a server-side fallback may answer with. Not shown in the model picker.
const EXTRA_PRICES = Object.freeze({
  anthropic: [
    { id: 'claude-opus-5', inPrice: 5, outPrice: 25 },
    { id: 'claude-opus-4-8', inPrice: 5, outPrice: 25 },
    { id: 'claude-sonnet-5', inPrice: 2, outPrice: 10 },
  ],
  openai: [],
});

// Listed models, then price-only models, then the chosen model's price for truly unknown ids.
function priceOf(provider, modelId, fallback) {
  const find = (list) => list?.find((m) => m.id === modelId);
  return find(PROVIDERS[provider]?.models) || find(EXTRA_PRICES[provider]) || fallback;
}

function costOf(price, { inTokens, cacheRead, outTokens }) {
  return (inTokens * price.inPrice + cacheRead * price.inPrice * 0.1 + outTokens * price.outPrice) / 1e6;
}

// Anthropic usage -> billed parts. With server-side fallbacks, top-level usage covers only the
// attempt that answered; usage.iterations (when present) lists every billed attempt.
function anthropicParts(u, model) {
  const one = (x, m) => ({
    model: x.model || m,
    inTokens: (x.input_tokens || 0) + (x.cache_creation_input_tokens || 0),
    cacheRead: x.cache_read_input_tokens || 0,
    outTokens: x.output_tokens || 0,
  });
  return Array.isArray(u.iterations) && u.iterations.length ? u.iterations.map((it) => one(it, model)) : [one(u, model)];
}

const sum = (parts, k) => parts.reduce((t, p) => t + p[k], 0);

function httpError(provider, status, data) {
  const detail = data?.error?.message || '';
  if (status === 401) return new AIError(`${provider} rejected the API key (401). Check it in ⚙︎ settings.`);
  if (status === 404) return new AIError(`Model not found (404): ${detail}`);
  if (status === 429) return new AIError(`Rate limited (429). Give the elves a moment and retry. ${detail}`);
  return new AIError(`${provider} error ${status}: ${detail || 'unknown error'}`);
}

async function postJSON(url, headers, body) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (err) {
    throw new AIError(`Couldn't reach the AI provider (${err.message}). Check your network.`);
  }
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

// ---- streaming (Server-Sent Events) ----

// Parses a fetch body as SSE. Robust to chunks split mid-line or mid-UTF-8 character,
// and to \r\n, \r or \n line endings. Yields { event, data } per dispatched event.
export async function* readSSE(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let event = '';
  let data = [];
  function* dispatch() {
    if (data.length) yield { event: event || 'message', data: data.join('\n') };
    event = '';
    data = [];
  }
  function* take(line) {
    if (line === '') {
      yield* dispatch();
      return;
    }
    if (line.startsWith(':')) return; // comment / keep-alive
    const i = line.indexOf(':');
    const field = i === -1 ? line : line.slice(0, i);
    let value = i === -1 ? '' : line.slice(i + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buf += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buf.search(/[\r\n]/)) !== -1) {
        // A trailing \r may be the first half of a \r\n split across chunks: wait for more.
        if (!done && buf[nl] === '\r' && nl === buf.length - 1) break;
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + (buf.startsWith('\r\n', nl) ? 2 : 1));
        yield* take(line);
      }
      if (done) {
        if (buf) yield* take(buf);
        yield* dispatch();
        return;
      }
    }
  } finally {
    reader.releaseLock?.();
  }
}

async function postStream(url, headers, body) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (err) {
    throw new AIError(`Couldn't reach the AI provider (${err.message}). Check your network.`);
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    return { res, data, failed: true };
  }
  return { res, failed: false };
}

function parseJSON(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function emitText(onText, delta, full) {
  try {
    onText(delta, full);
  } catch (err) {
    console.error('onText callback failed', err); // a UI bug must not lose the paid-for reply
  }
}

async function guardStream(provider, promise) {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof AIError) throw err;
    throw new AIError(`${provider} stream broke off (${err.message}). Try again.`);
  }
}

// Rebuilds the exact Messages API response (content blocks incl. thinking + signature) from stream events.
async function readAnthropicStream(res, model, onText) {
  const content = [];
  const toolJSON = {};
  let usage = {};
  let stopReason = null;
  let modelOut = model;
  let text = '';
  let stopped = false;
  for await (const { event, data } of readSSE(res.body)) {
    const ev = parseJSON(data);
    if (!ev) continue;
    const type = ev.type || event;
    if (type === 'message_start') {
      modelOut = ev.message?.model || modelOut;
      usage = { ...(ev.message?.usage || {}) };
    } else if (type === 'content_block_start') {
      content[ev.index] = { ...ev.content_block };
    } else if (type === 'content_block_delta') {
      const block = content[ev.index];
      const d = ev.delta || {};
      if (!block) continue;
      if (d.type === 'text_delta') {
        block.text = (block.text || '') + d.text;
        text += d.text;
        if (onText) emitText(onText, d.text, text);
      } else if (d.type === 'thinking_delta') {
        block.thinking = (block.thinking || '') + d.thinking;
      } else if (d.type === 'signature_delta') {
        block.signature = (block.signature || '') + d.signature;
      } else if (d.type === 'input_json_delta') {
        toolJSON[ev.index] = (toolJSON[ev.index] || '') + d.partial_json;
      } else if (d.type === 'citations_delta') {
        block.citations = [...(block.citations || []), d.citation];
      }
    } else if (type === 'content_block_stop') {
      if (toolJSON[ev.index] != null && content[ev.index]) content[ev.index].input = parseJSON(toolJSON[ev.index]) ?? {};
    } else if (type === 'message_delta') {
      if (ev.delta?.stop_reason) stopReason = ev.delta.stop_reason;
      usage = { ...usage, ...(ev.usage || {}) };
    } else if (type === 'message_stop') {
      stopped = true;
    } else if (type === 'error') {
      const msg = ev.error?.message || 'stream error';
      if (ev.error?.type === 'overloaded_error') throw new AIError(`Anthropic is overloaded right now. Retry in a moment. ${msg}`);
      throw new AIError(`Anthropic error: ${msg}`);
    }
  }
  if (!stopped && stopReason == null) throw new AIError('Anthropic stream ended early. Try again.');
  return { content: content.filter(Boolean), usage, stop_reason: stopReason, model: modelOut };
}

// Rebuilds a Chat Completions response body from stream chunks.
async function readOpenAIStream(res, model, onText) {
  let text = '';
  let usage = {};
  let modelOut = model;
  let done = false;
  for await (const { data } of readSSE(res.body)) {
    if (data === '[DONE]') {
      done = true;
      break;
    }
    const chunk = parseJSON(data);
    if (!chunk) continue;
    if (chunk.error) throw new AIError(`OpenAI error: ${chunk.error.message || 'stream error'}`);
    modelOut = chunk.model || modelOut;
    if (chunk.usage) usage = chunk.usage;
    const delta = chunk.choices?.[0]?.delta?.content;
    if (delta) {
      text += delta;
      if (onText) emitText(onText, delta, text);
    }
  }
  if (!done) throw new AIError('OpenAI stream ended early. Try again.');
  return { model: modelOut, usage, choices: [{ message: { content: text } }] };
}

// One request in either mode. Returns { res, data } where data has the non-streaming response shape.
async function send(provider, url, headers, body, model, onText) {
  if (typeof onText !== 'function') return postJSON(url, headers, body);
  const sent = await postStream(url, headers, body);
  if (sent.failed) return sent;
  if (!/text\/event-stream/i.test(sent.res.headers.get('content-type') || '')) {
    // Server (or a test mock) answered with a whole JSON body: accept it and emit its text once.
    const data = await sent.res.json().catch(() => ({}));
    const text = provider === 'Anthropic'
      ? (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')
      : data.choices?.[0]?.message?.content || '';
    if (text) emitText(onText, text, text);
    return { res: sent.res, data };
  }
  const read = provider === 'Anthropic' ? readAnthropicStream : readOpenAIStream;
  return { res: sent.res, data: await guardStream(provider, read(sent.res, model, onText)) };
}

async function callAnthropic(key, model, opts, withFallback = true) {
  const headers = {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  const body = {
    model,
    max_tokens: opts.maxTokens,
    system: opts.system,
    messages: opts.messages.map((m) => ({
      role: m.role,
      content: m.provider === 'anthropic' && m.raw ? m.raw : m.text,
    })),
    output_config: { effort: opts.effort || 'low' },
  };
  if (withFallback && ANTHROPIC_FALLBACK_MODELS.has(model)) {
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    body.fallbacks = 'default';
  }
  if (typeof opts.onText === 'function') body.stream = true;
  const { res, data } = await send('Anthropic', 'https://api.anthropic.com/v1/messages', headers, body, model, opts.onText);
  if (!res.ok) {
    if (withFallback && res.status === 400 && /fallback/i.test(JSON.stringify(data))) {
      return callAnthropic(key, model, opts, false);
    }
    throw httpError('Anthropic', res.status, data);
  }
  const content = data.content || [];
  const served = data.model || model;
  const parts = anthropicParts(data.usage || {}, served);
  return {
    refused: data.stop_reason === 'refusal', // chat() records the billed tokens, then throws
    parts, // per-attempt billing; chat() prices each part and strips this field
    text: content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
    raw: content, // replayed unchanged next turn (keeps thinking blocks valid)
    model: served,
    inTokens: sum(parts, 'inTokens'),
    cacheRead: sum(parts, 'cacheRead'),
    outTokens: sum(parts, 'outTokens'),
  };
}

async function callOpenAI(key, model, opts) {
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${key}` };
  const body = {
    model,
    max_completion_tokens: opts.maxTokens,
    messages: [{ role: 'system', content: opts.system }, ...opts.messages.map((m) => ({ role: m.role, content: m.text }))],
  };
  if (typeof opts.onText === 'function') {
    body.stream = true;
    body.stream_options = { include_usage: true };
  }
  const { res, data } = await send('OpenAI', 'https://api.openai.com/v1/chat/completions', headers, body, model, opts.onText);
  if (!res.ok) throw httpError('OpenAI', res.status, data);
  const u = data.usage || {};
  const cached = u.prompt_tokens_details?.cached_tokens || 0;
  return {
    text: data.choices?.[0]?.message?.content || '',
    raw: null,
    model: data.model || model,
    inTokens: (u.prompt_tokens || 0) - cached,
    cacheRead: cached,
    outTokens: u.completion_tokens || 0,
  };
}

/**
 * opts: { system, messages:[{role, text, raw?, provider?}], maxTokens, effort, purpose, onText? }
 * onText(deltaText, fullTextSoFar): optional. When given, the reply streams and onText fires per
 * text chunk; the resolved value has the same shape as the non-streaming call.
 * returns { text, raw, provider, model, cost, inTokens, outTokens, cacheRead }
 */
export async function chat(opts) {
  if (isDemoMode()) return demoChat(opts);
  const settings = loadSettings();
  const { provider } = settings;
  const key = getKey(provider);
  if (!key) throw new AIError('No API key yet. Open ⚙︎ settings to add one.');
  const chosen = activeModel(settings);
  if (!chosen.id) throw new AIError('No model selected. Open ⚙︎ settings.');

  const call = provider === 'anthropic' ? callAnthropic : callOpenAI;
  const { refused, parts, ...out } = await call(key, chosen.id, opts);

  const cost = (parts || [out]).reduce((t, p) => t + costOf(priceOf(provider, p.model, chosen), p), 0);
  recordSpend({
    provider,
    model: out.model,
    purpose: opts.purpose || 'call',
    inTokens: out.inTokens + out.cacheRead,
    outTokens: out.outTokens,
    cost,
  });
  if (refused) throw new AIError('The suspect clammed up (the model declined). Try rephrasing your question.');
  if (!out.text.trim()) throw new AIError('The AI returned an empty reply. Try again.');
  return { ...out, provider, cost };
}
