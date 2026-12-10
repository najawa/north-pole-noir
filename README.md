# North Pole Noir: The Great North Pole Heist

An AI whodunit you can play in your browser. Each case is a new mystery written by the AI. Something has been stolen at the North Pole, and you get 5 suspects and 15 questions. Every suspect is a separate AI character with its own alibi, secret and tell, and they lie. Name the thief to save Christmas.

Built in an hour at an AI hackathon meetup. It's a static single-page app: no build step, no dependencies.

## Play

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Serve the folder over http. Opening it as `file://` won't work because the API key is stored in a cookie, and browsers block cookies on `file://`.

1. Click **⚙︎** and paste an Anthropic or OpenAI API key, then pick a model.
2. **Open a new case.** The AI invents the crime, the suspects and one decisive contradiction.
3. Question the suspects. Watch their **nerves meter**: when it hits 8 or more, they're sweating.
4. **Make an accusation.** Santa gives the reveal.

## Features

- **Bring your own key.** The key is kept in a `SameSite=Strict` cookie in your browser and sent straight to the provider. There is no backend. Don't use it on a shared computer.
- **Spend HUD (💸).** Shows the running total, tokens in and out, a breakdown by model, and recent calls. Costs are estimated from token usage times list price; your provider's dashboard is the source of truth.
- **Drama.** Falling snow with blizzard bursts, iris-wipe transitions, slamming title cards with screen shake, typewriter text, flashes on a nervous suspect, and Web Audio sound stingers.
- **Mobile-friendly.** Works at phone width and respects `prefers-reduced-motion`.

## Models

| Provider | Default | Others |
|---|---|---|
| Anthropic | `claude-opus-5-5` | Sonnet 5.5, Haiku 5.5 (cheapest), Fable 5.2, or a custom model |
| OpenAI | `gpt-6.2-astra` | `gpt-6-luna`, `gpt-5-nano`, or a custom model |

Choose **Custom model** to enter any model id with your own per-1M-token prices.

## Code layout

| File | Role |
|---|---|
| `js/game.js` | Game flow and screens |
| `js/prompts.js` | Every prompt, plus case and nerves parsing |
| `js/ai.js` | Provider calls (Anthropic Messages, OpenAI Chat Completions) and cost math |
| `js/store.js` | Key cookie, settings and the spend ledger |
| `js/fx.js`, `js/snow.js` | Transitions and the particle effect |
| `js/main.js` | Boot, settings dialog, spend HUD |

## Tests

`tests/e2e.mjs` plays the full game in Chromium with mocked provider APIs, so it needs no key and costs nothing. It covers both providers, cost math, the cookie, a win, a loss, the 401 error, and mobile layout. Screenshots are saved to `tests/screenshots/`.

```bash
PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/e2e.mjs
```
