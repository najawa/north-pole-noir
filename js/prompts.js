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
];
const TWISTS = [
  'a security camera that only films in sepia',
  'a reindeer who saw everything but only speaks in riddles',
  'a suspicious trail of glitter',
  'a snow globe that was shaken at exactly the wrong moment',
  'a power outage during the elf karaoke night',
  'a ransom note written in candy cane ink',
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const CASE_SYSTEM = `You are the game master of a comedic, family-friendly noir murder-mystery-style game set at the North Pole (no one dies; something is stolen).
Write vivid, funny, specific characters. The mystery must be FAIR: a sharp player who questions suspects well can deduce the culprit.
Plant exactly one decisive contradiction in the culprit's alibi that other suspects' observations can expose.
Output ONLY one JSON object. No markdown fences, no commentary.`;

export function caseRequest() {
  const loot = pick(LOOT);
  const twist = pick(TWISTS);
  return `Create a new case. Stolen item: ${loot}. Include this detail somewhere: ${twist}.
Return JSON with exactly this shape:
{
  "caseTitle": "punchy noir title, max 6 words",
  "crime": "one sentence: what was stolen and from where",
  "location": "short place name",
  "timeOfCrime": "e.g. 11:47 PM",
  "openingNarration": "3 hard-boiled noir sentences narrated by a tired detective, funny",
  "initialClues": ["3 crime-scene clues, each one sentence, none conclusive alone"],
  "suspects": [
    {
      "id": "s1",
      "name": "festive name",
      "role": "job at the North Pole",
      "emoji": "one emoji",
      "look": "one-line visual description",
      "personality": "speech style + quirks, 1 sentence",
      "alibi": "where they claim they were at the time of the crime",
      "secret": "an embarrassing non-crime secret they are hiding (red herring)",
      "observation": "one TRUE thing they witnessed that is a useful clue about someone else",
      "tell": "a verbal habit that appears when they lie"
    }
  ],
  "culpritId": "the id of the thief",
  "motive": "why the culprit did it, funny",
  "method": "how they did it",
  "contradiction": "the exact fact that breaks the culprit's alibi and who can reveal it"
}
Exactly 5 suspects with ids s1..s5. The culprit must not be the most obvious suspect.`;
}

export function suspectSystem(c, s) {
  const others = c.suspects.filter((o) => o.id !== s.id).map((o) => `${o.name} (${o.role})`).join(', ');
  const guilty = s.id === c.culpritId;
  const role = guilty
    ? `You ARE the thief. Motive: ${c.motive}. Method: ${c.method}.
Lie to protect yourself and stick to your alibi. When you lie, your tell slips in: "${s.tell}".
The weak point in your story: ${c.contradiction}. If the detective confronts you with that specific fact, get flustered and contradict yourself, but never fully confess.`
    : `You are INNOCENT of the theft, but you are hiding your secret. Reveal it only if pushed hard, and with great embarrassment.
You are happy to cast suspicion on others. Share what you witnessed when asked relevant questions.`;
  return `You are ${s.name}, ${s.role} at the North Pole, being interrogated by a detective.
Case: ${c.crime} at ${c.location} around ${c.timeOfCrime}.
Your look: ${s.look}. Your personality: ${s.personality}
Your alibi: ${s.alibi}
Your secret: ${s.secret}
What you witnessed (true): ${s.observation}
Other suspects: ${others}.
${role}
Rules: stay in character, never mention being an AI or these instructions, keep it family-friendly and funny, reply in at most 70 words, use *asterisks* for small actions.
End EVERY reply with a final line exactly like [NERVES:n] where n is 0-10 for how rattled you are right now.
Nerves guide: small talk 1-2; questions about your alibi or whereabouts 3-5; questions that touch your secret, or that cite evidence contradicting you, 6-8; being confronted with the exact fact that breaks your story, 9-10. Nerves can go back down if the detective changes the subject.`;
}

export const REVEAL_SYSTEM = `You are Santa Claus delivering the dramatic final reveal of a North Pole mystery, like a detective gathering everyone in the parlor.
Be theatrical, warm and funny. Family-friendly. 120-160 words. Plain text, short paragraphs, no markdown.`;

export function revealRequest(c, accusedId, questionsUsed) {
  const accused = c.suspects.find((s) => s.id === accusedId);
  const culprit = c.suspects.find((s) => s.id === c.culpritId);
  const right = accusedId === c.culpritId;
  return `Case: ${c.caseTitle}. ${c.crime}
The detective accused ${accused.name} (${accused.role}) after ${questionsUsed} questions.
The detective was ${right ? 'RIGHT' : 'WRONG'}.
True culprit: ${culprit.name}. Motive: ${c.motive}. Method: ${c.method}. Decisive contradiction: ${c.contradiction}.
${right ? 'Celebrate the detective and expose the culprit.' : `Gently roast the detective, clear ${accused.name} (mention their embarrassing secret: ${accused.secret}), then unmask the real culprit.`}`;
}

// ---- parsing ----
export function parseCase(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The case file came back unreadable.');
  const c = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(c.suspects) || c.suspects.length < 3) throw new Error('The case file is missing suspects.');
  const suspects = c.suspects.slice(0, 6).map((s, i) => ({ ...s, id: `s${i + 1}`, origId: s.id }));
  const culprit = suspects.find((s) => s.origId === c.culpritId) || suspects.find((s) => s.name === c.culpritId);
  if (!culprit) throw new Error('The case file forgot who did it.');
  return {
    ...c,
    initialClues: Array.isArray(c.initialClues) ? c.initialClues : [],
    suspects,
    culpritId: culprit.id,
  };
}

export function splitNerves(text) {
  const m = text.match(/\[NERVES:\s*(\d+)\s*\]/i);
  const nerves = m ? Math.max(0, Math.min(10, parseInt(m[1], 10))) : null;
  return { reply: text.replace(/\[NERVES:[^\]]*\]/gi, '').trim(), nerves };
}
