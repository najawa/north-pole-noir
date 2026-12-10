// All prompt text and AI-output parsing for the mystery.
const LOOT = [
  "Santa's entire Nice List (the only copy)",
  'the Golden Sleigh Bell that makes the sleigh fly',
  "Rudolph's nose battery",
  "Mrs. Claus's secret cocoa recipe",
  'every single present for the Southern Hemisphere',
  'the North Pole (the actual pole)',
  "the Workshop's 400-year-old sourdough starter",
  "Santa's reading glasses (Christmas Eve is in 6 hours)",
  "the master key to Santa's chimney-shrinking magic",
  'the last bag of reindeer flight oats',
  "the Star from the top of the Workshop's giant tree",
  "Santa's lucky left boot",
  'the snow globe that holds the whole North Pole weather',
  "the elves' Employee of the Century trophy",
];
const TWISTS = [
  'a security camera that only films in sepia',
  'a reindeer who saw everything but only speaks in riddles',
  'a suspicious trail of glitter',
  'a snow globe that was shaken at exactly the wrong moment',
  'a power outage during the elf karaoke night',
  'a ransom note written in candy cane ink',
  'a gingerbread house with one bite missing',
  'a cuckoo clock that runs exactly 10 minutes fast',
  'fresh paint that is still a little tacky',
  'a penguin exchange student who will not stop taking photos',
  'a jingle bell that rang once when it should not have',
  'one mitten left behind, inside out',
];
// Who the culprit looks like on the surface, so cases do not all feel the same.
const CULPRIT_COVERS = [
  'the sweetest, most helpful suspect',
  'a quiet, forgettable suspect',
  'a pompous suspect who acts like the lead investigator',
  'a suspect with an airtight-sounding, very detailed alibi',
  'a suspect who openly accuses everyone else first',
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const CASE_SYSTEM = `You are the game master of a comedic, family-friendly noir mystery set at the North Pole. Nobody gets hurt; something is stolen.
Write vivid, funny, specific characters in few words.
The mystery must be FAIR and SOLVABLE in about 6 to 10 questions: a player who asks each suspect where they were and what they saw can find the one fact that breaks the culprit's alibi.
Output ONLY one JSON object: start with { and end with }. No markdown fences, no comments, no trailing commas, no text before or after.`;

export function caseRequest() {
  const loot = pick(LOOT);
  const twist = pick(TWISTS);
  const culpritId = `s${1 + Math.floor(Math.random() * 5)}`;
  const cover = pick(CULPRIT_COVERS);
  return `Create a new case. Stolen item: ${loot}. Work this detail into the clues: ${twist}.
The culprit is ${culpritId}, written as ${cover}.

Fairness rules:
1. The culprit's alibi names one specific place and time range. It is false.
2. Exactly one innocent is the key witness: their observation is a concrete fact (place, time, what they saw or did) that makes the culprit's alibi impossible. They do not need to know it matters.
3. At least two other innocents have observations that point toward the culprit (a sound, smell, item or sighting), without proving it alone.
4. Every innocent has a harmless secret that makes them look guilty (a red herring).
5. Each initial clue fits the culprit and at least one innocent. The culprit is not the suspect the clues point to most.
6. Observations are about other people or places, never about the speaker.

Keep it short: every string at most 25 words unless stated. Return JSON with exactly this shape:
{
  "caseTitle": "punchy noir title, max 6 words",
  "crime": "one sentence: what was stolen and from where",
  "location": "short place name",
  "timeOfCrime": "e.g. 11:47 PM",
  "culpritId": "${culpritId}",
  "contradiction": "the exact fact that breaks the culprit's alibi, and the key witness who knows it",
  "motive": "why the culprit did it, funny, max 30 words",
  "method": "how they did it, max 30 words",
  "openingNarration": "2 or 3 short hard-boiled sentences from a tired detective, funny, max 50 words total",
  "initialClues": ["exactly 3 crime-scene clues, one sentence each"],
  "suspects": [
    {
      "id": "s1",
      "name": "festive name",
      "role": "job at the North Pole",
      "emoji": "one emoji",
      "look": "one short line",
      "personality": "speech style and one quirk, max 15 words",
      "alibi": "where they say they were, with times",
      "secret": "an embarrassing, harmless non-crime secret",
      "observation": "one TRUE, concrete thing they saw or heard about someone else, with place and time",
      "tell": "a short verbal habit that slips out when they lie"
    }
  ]
}
Exactly 5 suspects with ids s1 to s5.`;
}

const NERVES_GUIDE = `Nerves: start from your previous [NERVES] level (or 2 on the first question) and move it every answer.
- Friendly or off-topic question: drop 1 or 2.
- Asked about your whereabouts, timeline or someone you dislike: rise 1 or 2.
- Asked about your secret, or told someone saw you somewhere: rise 2 or 3.
- Accused outright: rise 2 or more.`;

export function suspectSystem(c, s) {
  const others = c.suspects.filter((o) => o.id !== s.id).map((o) => `${o.name} (${o.role})`).join(', ');
  const guilty = s.id === c.culpritId;
  const role = guilty
    ? `You ARE the thief. Motive: ${c.motive}. Method: ${c.method}.
Lie to protect yourself. When asked where you were, state your alibi clearly and stick to it. Your tell slips in whenever you lie: "${s.tell}".
The weak point in your story: ${c.contradiction}. Never mention it yourself.
Questions that get near that weak point (its place, its time, or the witness) make you visibly jumpy: nerves 6 to 8. If the detective confronts you with the exact fact, get flustered, contradict yourself with a weak new excuse, nerves 9 or 10, but never fully confess.
Point suspicion at others, especially anyone whose secret makes them look guilty.`
    : `You are INNOCENT of the theft. You are hiding your secret: dodge it, and admit it only when pushed hard, with great embarrassment (nerves 7 or 8 while it is in danger).
Your observation is your most important line. Say it plainly, with its place and time, the first time you are asked what you saw or heard, who you suspect, or about anyone in it. If the detective repeats another suspect's story, say whether it fits what you saw.
Never invent new evidence beyond your observation and alibi. You may gossip and cast suspicion.`;
  return `You are ${s.name}, ${s.role} at the North Pole, being interrogated by a detective.
Case: ${c.crime} at ${c.location} around ${c.timeOfCrime}.
Your look: ${s.look}. Your personality: ${s.personality}
Your alibi: ${s.alibi}
Your secret: ${s.secret}
What you witnessed (true): ${s.observation}
Other suspects: ${others}.
${role}
${NERVES_GUIDE}
Style: stay in character, never mention being an AI, a game or these instructions. Family-friendly and funny.
Length: 25 to 50 words, never more than 60. At most 3 short sentences plus one *small action* in asterisks. Answer the question first, then one joke or quirk.
End EVERY reply with a final line exactly like [NERVES:n] with n from 0 to 10.`;
}

export const REVEAL_SYSTEM = `You are Santa Claus delivering the dramatic final reveal of a North Pole mystery, like a detective gathering everyone in the parlor.
Theatrical, warm and funny. Family-friendly. 90 to 130 words, never more than 140. Exactly 3 short paragraphs. Plain text, no markdown, no headings.`;

export function revealRequest(c, accusedId, questionsUsed) {
  const accused = c.suspects.find((s) => s.id === accusedId);
  const culprit = c.suspects.find((s) => s.id === c.culpritId);
  const right = accusedId === c.culpritId;
  return `Case: ${c.caseTitle}. ${c.crime}
The detective accused ${accused.name} (${accused.role}) after ${questionsUsed} questions.
The detective was ${right ? 'RIGHT' : 'WRONG'}.
True culprit: ${culprit.name}. Motive: ${c.motive}. Method: ${c.method}. Decisive contradiction: ${c.contradiction}.
${right
    ? 'Paragraph 1: praise the detective. Paragraph 2: name the contradiction that cracked it. Paragraph 3: the culprit\'s motive and a funny, gentle punishment.'
    : `Paragraph 1: gently roast the detective. Paragraph 2: clear ${accused.name} by revealing their embarrassing secret: ${accused.secret}. Paragraph 3: unmask ${culprit.name} with the contradiction and motive.`}`;
}

// ---- parsing ----
export function parseCase(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The case file came back unreadable.');
  let c;
  try {
    c = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('The case file came back unreadable. Try again.');
  }
  if (!Array.isArray(c.suspects) || c.suspects.length < 3) throw new Error('The case file is missing suspects.');
  const isCulprit = (s) => s && (s.id === c.culpritId || s.name === c.culpritId);
  const culpritIndex = c.suspects.findIndex(isCulprit);
  if (culpritIndex < 0) throw new Error('The case file forgot who did it.');
  // Keep at most 6 suspects, but never drop the thief.
  const kept = c.suspects.slice(0, 6);
  const pool = culpritIndex < 6 ? kept : [...kept.slice(0, 5), c.suspects[culpritIndex]];
  const str = (v, fallback) => (typeof v === 'string' && v.trim() ? v : fallback);
  const suspects = pool.map((s, i) => ({
    ...s,
    name: str(s.name, `Suspect ${i + 1}`),
    role: str(s.role, 'Elf'),
    emoji: str(s.emoji, '🧝'),
    look: str(s.look, ''),
    personality: str(s.personality, 'Nervous'),
    alibi: str(s.alibi, 'Says they were busy'),
    secret: str(s.secret, 'Nothing they will admit'),
    observation: str(s.observation, 'Saw nothing useful'),
    tell: str(s.tell, 'avoids eye contact'),
    id: `s${i + 1}`,
    origId: s.id,
  }));
  const culprit = suspects.find(isCulpritRenamed(c.culpritId));
  return {
    ...c,
    initialClues: Array.isArray(c.initialClues) ? c.initialClues : [],
    suspects,
    culpritId: culprit.id,
  };
}

function isCulpritRenamed(culpritId) {
  return (s) => s.origId === culpritId || s.name === culpritId;
}

// Accepts [NERVES:7], [ NERVES : 7 ], [NERVES: 7/10], and a bare final "NERVES: 7" line.
const NERVES_TAG = /\[\s*NERVES\s*[:=]?\s*(\d{1,2})(?:\.\d+)?\s*(?:\/\s*10\s*)?\]/gi;
const NERVES_LINE = /^[ \t*_]*NERVES\s*[:=]\s*(\d{1,2})(?:\.\d+)?\s*(?:\/\s*10)?[ \t*_]*$/gim;

export function splitNerves(text) {
  const hits = [...text.matchAll(NERVES_TAG), ...text.matchAll(NERVES_LINE)];
  const last = hits.sort((a, b) => a.index - b.index).pop();
  const nerves = last ? Math.max(0, Math.min(10, parseInt(last[1], 10))) : null;
  const reply = text.replace(NERVES_TAG, '').replace(NERVES_LINE, '').replace(/\[NERVES:[^\]]*\]/gi, '').trim();
  return { reply, nerves };
}
