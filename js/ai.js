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

function priceOf(provider, modelId, fallback) {
  return PROVIDERS[provider]?.models.find((m) => m.id === modelId) || fallback;
}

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
  const { res, data } = await postJSON('https://api.anthropic.com/v1/messages', headers, body);
  if (!res.ok) {
    if (withFallback && res.status === 400 && /fallback/i.test(JSON.stringify(data))) {
      return callAnthropic(key, model, opts, false);
    }
    throw httpError('Anthropic', res.status, data);
  }
  if (data.stop_reason === 'refusal') {
    throw new AIError('The suspect clammed up (the model declined). Try rephrasing your question.');
  }
  const content = data.content || [];
  const u = data.usage || {};
  return {
    text: content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
    raw: content, // replayed unchanged next turn (keeps thinking blocks valid)
    model: data.model || model,
    inTokens: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0),
    cacheRead: u.cache_read_input_tokens || 0,
    outTokens: u.output_tokens || 0,
  };
}

async function callOpenAI(key, model, opts) {
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${key}` };
  const body = {
    model,
    max_completion_tokens: opts.maxTokens,
    messages: [{ role: 'system', content: opts.system }, ...opts.messages.map((m) => ({ role: m.role, content: m.text }))],
  };
  const { res, data } = await postJSON('https://api.openai.com/v1/chat/completions', headers, body);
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
 * opts: { system, messages:[{role, text, raw?, provider?}], maxTokens, effort, purpose }
 * returns { text, raw, provider, model, cost }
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
  const out = await call(key, chosen.id, opts);

  const price = priceOf(provider, out.model, chosen);
  const cost = (out.inTokens * price.inPrice + out.cacheRead * price.inPrice * 0.1 + out.outTokens * price.outPrice) / 1e6;
  recordSpend({
    provider,
    model: out.model,
    purpose: opts.purpose || 'call',
    inTokens: out.inTokens + out.cacheRead,
    outTokens: out.outTokens,
    cost,
  });
  if (!out.text.trim()) throw new AIError('The AI returned an empty reply. Try again.');
  return { ...out, provider, cost };
}
