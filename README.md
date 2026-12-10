# North Pole Noir: The Great North Pole Heist

An AI whodunit you play in the browser. Something has been stolen at the North Pole. You get 5 suspects and 15 questions. Each suspect is a separate AI character with an alibi, a secret and a tell, and they lie. Name the thief to save Christmas.

Built in an hour at an AI hackathon meetup. It is a static single-page app: no build step, no dependencies, no backend.

## Play

**Online:** https://najawa.github.io/north-pole-noir/ (bring your own key, or try the free [demo case](https://najawa.github.io/north-pole-noir/?demo)).

**Locally:**

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Serve the folder over http. Opening `index.html` as `file://` won't work: the API key is stored in a cookie, and browsers block cookies on `file://`.

1. Click **⚙︎**, paste an Anthropic or OpenAI API key, pick a model, and **Save**.
2. **Open a new case.** The AI invents the crime, five suspects and one decisive contradiction.
3. Question the suspects. Watch each **nerves meter** (0 to 10). A big jump shakes the screen; 8 or more means they're sweating.
4. **Make an accusation.** Santa gives the reveal and the truth panel shows the slip-up.

## Demo tips

Presenting this live? See [DEMO.md](DEMO.md) for a 3-minute run sheet: pre-flight checklist, beat-by-beat script, audience prompts and a fallback plan.

## Cost and speed

Figures from a live run on Claude Opus 5.5 (estimates from the 💸 HUD):

- A full game (case, 6 questions, reveal) cost **$0.15 to $0.19**. The case file is most of that, about $0.11.
- Writing a case takes about **60 seconds**. Suspect replies and the reveal take a few seconds each.

**Background case preparation.** So you don't wait a minute, the next case is written in the background:

- when you save a key in ⚙︎,
- when the title screen shows,
- after each result screen.

Only one case is prepared at a time, and the next **Open a new case** uses it. If it is ready, the board opens in about 4 seconds. If it is still being written, the loading screen waits for it.

**Cost implication:** that background case is billed even if you never play it. Saving a key and closing the tab, or finishing a game and leaving, each spend about one case file (about $0.11 on Opus 5.5). Pick Claude Haiku 5.5 or a cheap OpenAI model to make this negligible. If you change provider or model after a case was prepared, that case is discarded and a new one is written on the new model (the discarded one is still billed).

## Features

- **Bring your own key.** No backend: the browser calls the provider directly. See [Security](#security).
- **Spend HUD (💸).** Running total, tokens in and out, a breakdown by model, recent calls, and a reset button. Costs are estimated from the token usage each API response reports times list price (cached input at 10%). Your provider's dashboard is the source of truth.
- **Streaming replies.** Suspects' answers stream in word by word as the model writes them.
- **Drama.** Layered snow with blizzard bursts, iris wipes that open from where you clicked, letter-by-letter title slams with screen shake, a swinging interrogation lamp, a red flash on a sweating suspect.
- **Sound (🔊 in the HUD).** A synthesized music-box score with distant sleigh bells, plus effects for slams, wipes, typing, the accusation and the verdict. All Web Audio, no audio files. Mute is remembered.
- **Share card (📸).** The result screen renders a 1200x630 case-file image to share or download.
- **Offline demo mode.** Open `/?demo` (or the title-screen link) to play a hand-written case with no key, no AI calls and no cost.
- **Mobile-friendly.** Works at phone width and respects `prefers-reduced-motion`.

## Models

| Provider | Default | Others |
|---|---|---|
| Anthropic | `claude-opus-5-5` | Sonnet 5.5, Haiku 5.5 (cheap + fast), Fable 5.2 (most capable), or a custom model |
| OpenAI | `gpt-6.2-astra` | `gpt-6-luna`, `gpt-5-nano`, or a custom model |

Choose **Custom model…** to enter any model id with your own per-1M-token prices. Prices live in `js/ai.js`.

## Security

- The key is stored in a `SameSite=Strict` cookie (`npn_anthropic_key` or `npn_openai_key`, 30 days, `Secure` on https). **Forget key** in ⚙︎ deletes it.
- The game sends the key only to the provider's API (`api.anthropic.com` or `api.openai.com`).
- Because it is a cookie, the browser also sends it with requests for the game's own files. The cookie's path is limited to the game's folder (for example `/north-pole-noir/` on GitHub Pages), so other sites on the same host don't receive it, but the host serving the game does. On the GitHub Pages copy that host is GitHub; locally it is your own `python3 -m http.server`. If you fork and host it yourself, your server will see visitors' keys in request headers, so don't log them.
- A key held in the browser is readable by any script running on the page (Anthropic calls send the `anthropic-dangerous-direct-browser-access` header to allow this). Use a key with a low spend limit, and don't use it on a shared computer.

## Code layout

| File | Role |
|---|---|
| `index.html` | Page shell, HUD and settings dialog |
| `js/main.js` | Boot, settings dialog, spend HUD |
| `js/game.js` | Game flow, screens and background case preparation |
| `js/prompts.js` | Every prompt, plus case and nerves parsing |
| `js/ai.js` | Provider calls (Anthropic Messages, OpenAI Chat Completions), model list and cost math |
| `js/store.js` | Key cookie, settings and the spend ledger |
| `js/fx.js`, `js/snow.js` | Transitions, stingers and the snow |
| `js/dom.js` | Tiny element and money helpers |
| `css/styles.css` | All styling |

## Tests

Both tests drive Chromium through Playwright and start their own `python3 -m http.server`. Point `PLAYWRIGHT_CORE` at a `playwright-core` install (or have it resolvable from the repo).

### `tests/e2e.mjs`: mocked, free

Plays full games with mocked Anthropic and OpenAI APIs, so it needs no key and costs nothing. Covers both providers, the background case preparation (one case-file call for save plus open), request headers and body, cost math, the cookie, a win, a loss, the 401 error, and mobile layout. Screenshots go to `tests/screenshots/`.

```bash
PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/e2e.mjs
```

It serves on port 8765; set `E2E_PORT` to use another.

### `tests/live.mjs`: real API, spends money

A smoke test against the real Anthropic API: waits on the title screen for the background case, opens it, asks two suspects three questions each, accuses, and prints the case, every reply, the nerves readings and the final 💸 total. It **spends real money**: about $0.15 to $0.20 per run measured on Opus 5.5 (the script header allows for up to $0.40). Screenshots and `transcript.json` go to `tests/screenshots/live/`. It serves on port 8766.

```bash
ANTHROPIC_API_KEY=sk-ant-... PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/live.mjs
# cheaper run:
LIVE_MODEL=claude-haiku-5-5 ANTHROPIC_API_KEY=sk-ant-... PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/live.mjs
```

`LIVE_MODEL` defaults to `claude-opus-5-5`.
