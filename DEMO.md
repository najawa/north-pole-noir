# North Pole Noir: 3-minute live demo run sheet

One screen, one presenter, one stolen Christmas treasure. The audience picks the suspect and votes on the thief.

## Pre-flight (10 minutes before)

- [ ] Start the server from the repo root: `python3 -m http.server 8000`
- [ ] Open http://localhost:8000 in Chrome. Close every other tab.
- [ ] Click **⚙︎**, paste the Anthropic key, pick **Claude Opus 5.5**, click **Save**. Do this before the projector is on: the key field has a **Show** button, so never open ⚙︎ on screen with it toggled.
- [ ] Open **💸** and click **Reset meter**, so the HUD shows only the demo's spend.
- [ ] Leave the title screen up for at least 60 seconds. A case is being written in the background. It is ready when the 💸 meter jumps from `$0.0000` to about `$0.11` (one "case file" call).
- [ ] Sound on: laptop volume up, projector or room audio routed to the laptop. The stingers are Web Audio and only play after your first click on the page. (An in-app sound toggle is planned; if it has landed, check it is on.)
- [ ] Zoom the browser to 125% (Cmd and + twice) for the projector.
- [ ] Turn on Do Not Disturb. Hide the bookmarks bar.
- [ ] Do not click **Open a new case** until you are on stage. That pre-written case is your 4-second opening.

## The script (3:00)

### 0:00 Hook (15s)

**Say:** "Somebody robbed the North Pole tonight. Five suspects, fifteen questions, and every one of them is an AI that is lying to you. We built this in an hour. Let's solve it together."

### 0:15 Open the case (20s)

**Click:** 🔍 **Open a new case**.

The board opens in about 4 seconds because the case was written while you talked. Let the **CASE #** title card slam and the blizzard hit. Pause. Let the room react.

**Say:** "Every case is brand new. The AI just invented this crime, these five elves, and exactly one contradiction that gives the thief away."

### 0:35 Read one clue (20s)

Point at the **📌 Crime scene** pinboard. Read one clue aloud, in your best noir voice.

**Say:** "Hold on to that one. It matters."

### 0:55 Interrogate (55s)

**Ask the room:** "Who looks guilty? Shout a name." Click that suspect's card.

Ask one warm-up from the quick chips ("Where exactly were you at ..."). Then type a pointed question that uses the clue you read, for example:

> "A witness puts you at the scene at 11:47. Explain that."

Each reply takes a few seconds. Watch the **nerves meter** on the left. Under pressure it usually climbs into the 3 to 7 range ("uneasy" or "rattled"), and a jump of 3 or more shakes the screen. If it hits 8, the screen flashes red, shakes hard, and the "dun dun" stinger plays: milk it.

**Say:** "Every suspect is its own AI with a private secret and a tell, a little habit that slips out when they lie. Did anyone catch the tell?"

If time allows, one more question, or the chip **"I know you're hiding something."**

### 1:50 The 💸 HUD (20s)

**Click:** 💸 in the top bar.

**Say:** "Bring your own key, so you should know what you're spending. Every call is metered from the token usage the API returns: total, tokens in and out, by model, recent calls. A whole game on Claude Opus 5.5 is about 15 to 19 cents."

Click anywhere outside the panel to close it.

### 2:10 Accuse (30s)

**Click:** ⚖️ **Make an accusation**.

**Ask the room:** "Hands up for each suspect." Point at each card in the lineup, count hands, click the winner.

"J'ACCUSE!" slams. The reveal takes a few seconds to write.

### 2:40 The reveal (20s)

Santa delivers the parlor scene: a gold "CASE CLOSED" or a red "WRONG ELF". Read the first line of the speech aloud, then point at **🗂 The truth** and the slip-up.

**Say:** "Right or wrong, the clue was there the whole time. That's the fairness rule: one contradiction, and the other suspects can expose it. Thanks, detectives."

## Audience participation prompts

- "Who looks guilty? Shout a name." (picks the suspect)
- "What should I ask them? Give me one question." (use it if it is short and clean)
- "Did anyone catch the tell?"
- "Hands up for each suspect." (the accusation vote)
- Spare: "Is anyone in here a better detective than me? Come drive."

## Fallback plan

| Problem | Do this |
|---|---|
| Board does not appear, loading screen keeps cycling | Keep talking: "The elves are fabricating a crime." A fresh case takes about 60 seconds. Fill with the "how it was built" points below. |
| Error screen ("The case hit a snag") | Click **Try again**. The message says what failed (401 bad key, 429 rate limit, network). |
| Suspect reply fails | The error shows in the chat and your question is put back in the box. Click **Ask** again. |
| Opus is too slow on the day | ⚙︎, pick **Claude Haiku 5.5 (cheap + fast)**, **Save**. Suspect replies switch right away. A case already prepared (or still being written) is still used for the next game, so reload the page if you need the next case written on Haiku. Rehearse this once so you know its timing. |
| No network at all | Offline demo mode (`?demo`) is planned. If it has landed, open http://localhost:8000/?demo. If not, show the e2e screenshots in `tests/screenshots/` (run `tests/e2e.mjs` beforehand to create them). |
| Reveal fails after the vote | Click **Try again** on the error screen. It retries the same accusation. |

## How it was built (talking points)

- **An hour, no build step.** Vanilla JS modules, one `index.html`, one CSS file. No framework, no bundler, no backend. Serve the folder and play.
- **Bring your own key.** The browser calls Anthropic or OpenAI directly. The key lives in a `SameSite=Strict` cookie.
- **Each suspect is its own system prompt.** Five separate AI characters, each with an alibi, a private secret (an embarrassing red herring), what they really saw, and a tell. Only the thief's prompt knows it is guilty.
- **Fair by design.** The case generator plants exactly one decisive contradiction in the thief's alibi that another suspect can expose. Confront the thief with that exact fact and they get flustered.
- **Nerves are model-reported.** Each suspect reports how rattled it is (0 to 10) in a hidden tag at the end of every reply, which drives the meter, the shake, and the stinger.
- **Spend tracking from usage tokens.** Every call records input, cached, and output tokens times list price into the 💸 ledger.
- **No waiting at the start.** The next case is written in the background as soon as a key is saved or the title screen shows, so "Open a new case" is instant.
- **Tested both ways.** A Playwright e2e plays whole games against mocked Anthropic and OpenAI APIs (free, no key), and a live smoke test plays a real game against the real API.
