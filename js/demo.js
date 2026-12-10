// Offline demo mode: one hand-written case and canned, in-character replies.
// No network, no key. Same contract as chat() in ai.js, so the game cannot tell the difference.

export const DEMO_CASE = Object.freeze({
  caseTitle: 'The Big Chill at Karaoke Night',
  crime: "Mrs. Claus's secret cocoa recipe was stolen from the locked recipe safe in the Claus Kitchen.",
  location: 'The Claus Kitchen',
  timeOfCrime: '11:47 PM',
  openingNarration:
    'The lights went out at 11:44, right in the middle of elf karaoke night, and when they came back the recipe safe was hanging open like a mouth at a magic show. Somewhere out there, somebody was about to make cocoa that tasted exactly like home, and it was my job to find out who. I loosened my scarf, ate a candy cane for courage, and called in the usual suspects.',
  initialClues: [
    'The safe\'s battery log shows it was opened with a valid keycard at 11:47 PM, during the blackout, but the card number is smudged.',
    'A trail of cocoa-dusted, elf-sized boot prints leads from the kitchen toward the Karaoke Hall.',
    'The main breaker in the Karaoke Hall basement was switched off by hand. Breakers do not trip themselves into the OFF position.',
  ],
  suspects: [
    {
      id: 's1',
      name: 'DJ Jingles McTinsel',
      role: 'Karaoke DJ and self-appointed hype elf',
      emoji: '🎤',
      look: 'Tinsel headphones, a sequined vest, and sunglasses he refuses to remove indoors.',
      personality: 'Talks like a late-night radio host, narrates his own life, and calls everyone "caller".',
      alibi: 'In the DJ booth all night, running the karaoke sign-up sheet.',
      secret: 'He cannot sing a note. His famous "live" encore is a recording with auto-tune cranked to eleven.',
      observation: 'When the power died at 11:44, the karaoke machine went dead and the stage was dark AND empty. Sergeant Sprocket was up next with "Blue Christmas", and he never showed. The slot was skipped.',
      tell: 'Ends lies with "and that is the truth, folks."',
    },
    {
      id: 's2',
      name: 'Gingersnap Pruitt',
      role: 'Head Pastry Chef and Mrs. Claus\'s bitter cocoa rival',
      emoji: '🧁',
      look: 'Flour to the elbows, a towering chef hat, and a rolling pin she holds like a gavel.',
      personality: 'Sweet as frosting on top, sharp as a cookie cutter underneath; says "sugar" a lot.',
      alibi: 'Alone in the bakery next door, checking on 300 gingerbread men in the ovens.',
      secret: 'Her award-winning "family recipe" gingerbread is a store-bought box mix. Every year. For forty years.',
      observation: 'Through the bakery window at 11:46 she saw a flashlight with a RED lens bobbing through the dark kitchen. Only Workshop Security carries red-lens flashlights.',
      tell: 'Says "bless your heart" right before a lie.',
    },
    {
      id: 's3',
      name: 'Sergeant Sprocket',
      role: 'Head of Workshop Security',
      emoji: '🔦',
      look: 'Pressed uniform, a red-lens flashlight on his belt, and suspiciously brown-dusted boots.',
      personality: 'By-the-book, talks in police jargon and full sentences, and takes himself extremely seriously.',
      alibi: 'On stage at elf karaoke, singing "Blue Christmas" at 11:47, "in front of a hundred witnesses".',
      secret: 'The Head of Security is afraid of the dark and sleeps with a Rudolph night-light that plays "Jingle Bells".',
      observation: 'At about 11:30 he saw Pip Snowberry sneaking out of the stables with a bucket.',
      tell: 'Clears his throat and says "for the record" when he lies.',
    },
    {
      id: 's4',
      name: 'Pip Snowberry',
      role: 'Junior reindeer stable hand',
      emoji: '🦌',
      look: 'Oversized antler earmuffs, hay in his hair, and a bucket he keeps hiding behind his back.',
      personality: 'Jittery, over-explains everything, and apologizes to furniture.',
      alibi: 'Mucking out the reindeer stables all evening.',
      secret: 'He has been sneaking Blitzen candy canes after bedtime, which is why Blitzen has been flying in loop-de-loops.',
      observation: 'At 11:43, a minute BEFORE the lights went out, he saw Sergeant Sprocket go down the basement stairs under the Karaoke Hall, where the breaker box is.',
      tell: 'Says "honest-to-Rudolph" when he is fibbing.',
    },
    {
      id: 's5',
      name: 'Auntie Marzipan',
      role: 'Elf HR manager and front-row karaoke critic',
      emoji: '🧶',
      look: 'Half-moon glasses, a half-knitted scarf ten feet long, and a clipboard of grievances.',
      personality: 'Gossipy, polite, and keeps score of everything; never drops a stitch or a rumor.',
      alibi: 'Front row at karaoke, knitting, from 11:00 until midnight.',
      secret: 'She secretly writes "Elf on the Shelf Talk", the anonymous gossip column everyone pretends not to read.',
      observation: 'She was dreading Sprocket\'s "Blue Christmas" (she has heard it before), and nobody ever went up for it. She also saw Gingersnap in the lit bakery window the whole time, because the bakery ovens run on a separate generator.',
      tell: 'Pats her knitting and says "I would never gossip, dear" before stretching the truth.',
    },
  ],
  culpritId: 's3',
  motive: 'Mrs. Claus banned him from the cocoa urn after he drank 41 mugs on one night shift, and he decided to brew his own. Lots of it.',
  method: 'He slipped down to the Karaoke Hall basement and flipped the main breaker at 11:44, crossed to the dark kitchen with his red-lens flashlight, opened the safe with his master security keycard at 11:47, and tiptoed back through the dark in cocoa-dusted boots.',
  contradiction: 'Sprocket swears he was on stage singing "Blue Christmas" at 11:47, but the power was out from 11:44 to 11:50, so the karaoke machine was dead, and DJ Jingles and Auntie Marzipan both say his slot was skipped and the stage was empty. Pip saw him heading to the basement breaker box at 11:43.',
});

// ---------- interrogation script ----------
// Category order matters: the first match wins.
const CATEGORIES = [
  ['confront', /\b(empty|skipped|skip|never (showed|came|sang|went)|nobody (was|went|sang)|basement|breaker|fuse|stairs|machine|red lens|red-lens|flashlight|keycard|card|boots?|footprints?|prints|pip (saw|says|said)|jingles (saw|says|said)|marzipan (saw|says|said))\b/],
  ['pressure', /\b(power|outage|blackout|lights?|dark|darkness)\b/],
  ['who', /\b(who|suspect|suspicious|blame|anyone else|someone else)\b/],
  ['accuse', /\b(steal|stole|stolen|thief|took|take|did it|guilty|confess|admit)\b/],
  ['secret', /\b(secret|hiding|hide|lying|liar|lie|truth|embarrass\w*|what aren't you)\b/],
  ['probe', /\b(sing|sang|song|karaoke|stage|blue christmas|perform\w*|microphone)\b/],
  ['alibi', /\b(where|alibi|when|time|doing|were you)\b/],
  ['saw', /\b(see|saw|seen|notice\w*|witness\w*|hear|heard|spot\w*|observe\w*)\b/],
];

function classify(text) {
  const t = String(text || '').toLowerCase();
  const hit = CATEGORIES.find(([, re]) => re.test(t));
  return hit ? hit[0] : 'fallback';
}

// Each line is [text, nerves]. Repeats in a category step through the list, then hold on the last line
// (fallback cycles instead so it keeps feeling fresh).
const SCRIPTS = {
  'DJ Jingles McTinsel': {
    alibi: [
      ['*adjusts sunglasses* Caller, I was in the DJ booth from 9 PM sharp, spinning hits and running the sign-up sheet. You want proof? Ask anyone who suffered through the Tap-Dancing Elves\' version of "Feliz Navidad".', 1],
      ['*taps the booth* Same answer, different hour, caller. Booth. All night. I have the sign-up sheet right here, and every slot has my tidy little checkmark. Well. Every slot but one.', 2],
    ],
    saw: [
      ['*leans into an imaginary mic* Here is the hot track, caller. Lights die at 11:44. Machine goes dead. Next on my sheet? Sergeant Sprocket, "Blue Christmas". And that stage stayed dark AND empty. He never showed. I skipped the slot.', 2],
      ['*flips the sign-up sheet around* See this? "11:45, Sgt. Sprocket, Blue Christmas." No checkmark. I check off every singer. That man did not sing tonight, caller. Not a single blue note.', 2],
    ],
    who: [
      ['Coming up next on Suspicion FM: a certain Head of Security who signed up to sing and then vanished like a dropped mic. Also, Gingersnap hates Mrs. Claus\'s cocoa. But hate is not a crime, caller. Usually.', 2],
    ],
    accuse: [
      ['*gasps into his headphones* Me? Caller, I was chained to that booth by my own extension cord! When the power died I sat in the dark humming my own jingle. Ask Auntie Marzipan; she heard every bar.', 3],
    ],
    secret: [
      ['*sunglasses slide down* Hiding something? Me? I am an open book, caller. A loud, sparkly book. And that is the truth, folks.', 5],
      ['*whispers* Okay. Off the air. I cannot sing. At all. My big "live" encore every year is a recording with the auto-tune cranked to eleven. If the elves find out, my career is a silent night.', 7],
    ],
    probe: [
      ['Karaoke night was going great, caller. Peaked at 11:30 with Blitzen\'s power ballad. Then 11:44, darkness. Funny thing: the next singer on my sheet, Sergeant Sprocket, never made it to the stage.', 2],
    ],
    pressure: [
      ['*mimes a record scratch* 11:44, the whole hall goes black. The karaoke machine: dead. Mics: dead. Anybody claiming they were singing through that? Caller, nobody was singing. The stage was empty.', 2],
    ],
    confront: [
      ['*nods slowly* You have been listening to the right station, caller. Empty stage, dead machine, skipped slot. Sprocket was NOT up there. I would put that on the air.', 2],
    ],
    fallback: [
      ['*spins on his stool* Great question, caller, but this is a Christmas-crime call-in show. Ask me about tonight, the stage, or who signed up to sing.', 1],
      ['*drumroll on the desk* You know what this interrogation needs? A soundtrack. Ask me something juicy and I will drop a beat.', 1],
      ['*checks the sign-up sheet* Want my professional tip, caller? Follow the setlist. One singer on here had a very convenient no-show.', 2],
    ],
  },
  'Gingersnap Pruitt': {
    alibi: [
      ['*dusts flour off her apron* In my bakery, sugar. Alone, with 300 gingerbread men and a timer. Our ovens run on their own generator, so when the hall went dark my kitchen stayed bright as a Christmas tree.', 2],
      ['Still the bakery, sugar. I can show you 300 gingerbread men who will vouch for me. They are very quiet witnesses, but they are baked to perfection.', 2],
    ],
    saw: [
      ['*points her rolling pin* My window looks straight into the Claus Kitchen. At 11:46, in the pitch dark, I saw a flashlight bobbing around in there. A RED light. Only Workshop Security carries those red-lens torches.', 3],
      ['*lowers her voice* Red beam, 11:46, right by the safe. I thought it was a security patrol. Silly me, sugar. Security was supposedly busy singing.', 3],
    ],
    who: [
      ['*sniffs* Everyone looks at me because I think Mrs. Claus\'s cocoa is "a touch chalky". But I saw a red security flashlight in that kitchen, sugar. Go ask the Sergeant why his little light was out for a stroll.', 3],
    ],
    accuse: [
      ['*slams the rolling pin down* Bless your heart, you think I want HER recipe? Sugar, I would sooner frost a cake with toothpaste. I was in my bakery, lights on, in full view of the window.', 4],
    ],
    secret: [
      ['Bless your heart, I have nothing to hide but my oven mitts. *her eye twitches*', 5],
      ['*collapses onto a flour sack* Fine! My "family recipe" gingerbread? It is a box mix. Forty years. Forty blue ribbons. If the judges find out, I will have to move to the South Pole.', 7],
    ],
    probe: [
      ['Karaoke? Sugar, I do not sing in public; I am a professional. But from my window I could see the hall go dark at 11:44. Nobody sang anything after that.', 2],
    ],
    pressure: [
      ['When the lights went out, everything went black except my bakery, sugar. Which is exactly why I could see that red flashlight moving through the Claus Kitchen at 11:46.', 3],
    ],
    confront: [
      ['*folds her arms* Red lens, sugar. Security issue. And whoever left those cocoa boot prints was elf-sized, so you can stop looking at my size-twelve baker\'s clogs.', 3],
    ],
    fallback: [
      ['*rolls out dough aggressively* Sugar, I have 300 gingerbread men about to burn. Ask me something useful.', 2],
      ['Would you like a cookie while you think of a better question? They are homemade. *her eye twitches* Mostly.', 3],
      ['*taps the window* All I know is what I saw through this glass. Ask me about it, sugar.', 2],
    ],
  },
  'Sergeant Sprocket': {
    alibi: [
      ['*clears throat* For the record, at 23:47 hours I was on stage performing "Blue Christmas" before a hundred witnesses. A moving rendition. Several elves wept.', 3],
      ['*straightens badge* I have already provided my statement. Stage. Microphone. "Blue Christmas". For the record, my vibrato was exceptional.', 4],
    ],
    saw: [
      ['As Head of Security I observe everything. At approximately 23:30, Pip Snowberry exited the stables carrying an unexplained bucket. Highly irregular. I suggest you follow the bucket.', 3],
      ['*taps his notebook* Bucket. Stables. Pip Snowberry. 23:30. That is my official observation, and I stand by every word of it.', 3],
    ],
    who: [
      ['Professionally? The pastry chef. Gingersnap Pruitt has publicly called that cocoa "chalky". Motive, opportunity, flour everywhere. Also keep an eye on the reindeer boy and his bucket.', 4],
    ],
    accuse: [
      ['*hand on heart* Detective, I am the Head of Security. I protect that safe. For the record, I was singing. Publicly. Loudly. Ask anyone. Well, ask anyone who was not in the dark.', 5],
    ],
    secret: [
      ['*clears throat* For the record, security personnel have no secrets. We have classified information. Which is different.', 6],
      ['*face goes red* Fine. The Head of Security is... not fond of the dark. I sleep with a Rudolph night-light. It plays "Jingle Bells". That is NOT a crime, detective.', 7],
    ],
    probe: [
      ['*clears throat* For the record, my "Blue Christmas" was the highlight of the evening. I hit the high note. Twice. The microphone was positively humming.', 5],
      ['*tugs collar* The song? It is about being blue. At Christmas. I sang it with great feeling. For the record, I do not recall the exact verses. Artistic process.', 6],
    ],
    pressure: [
      ['*clears throat* The blackout? I... kept singing. A cappella. In the dark. For the record, the true professional never stops performing. The crowd loved it. I assume. I could not see them.', 6],
      ['*sweat beads under his cap* Power or no power, a Sprocket finishes his song. For the record. It was very... acoustic.', 7],
    ],
    confront: [
      ['*flashlight clatters to the floor* The stage was EMPTY? That is... the DJ is mistaken. For the record, I was standing very still. In a dark corner of the stage. Which is still the stage!', 8],
      ['*mops forehead with his badge* The basement? I was... inspecting the breaker. For security! Before the outage. Which I did not cause. For the record, I was ALSO on stage. Both. Simultaneously.', 9],
      ['*voice cracks* Dead machine, skipped slot, red flashlight, cocoa on my boots... *looks down at his boots* For the record, that is ordinary brown dust. Very ordinary. I want a lawyer. Or a mug of cocoa. Not THAT cocoa!', 10],
    ],
    fallback: [
      ['*clicks his flashlight on and off* Detective, this interview will proceed by the book. Ask a relevant question.', 3],
      ['*polishes badge* I have filed 412 incident reports this year. Every one of them spotless. Much like my conscience.', 3],
      ['*glances at his boots, then quickly away* Is there anything else? I have a perimeter to secure.', 4],
    ],
  },
  'Pip Snowberry': {
    alibi: [
      ['*hides bucket* The stables! All evening! Mucking out! Mostly. I stepped out for a second around 11:40 to get some, um, air. Sorry. *apologizes to a nearby chair*', 3],
      ['I was at the stables, honest. Well, and the little walk by the Karaoke Hall. Which is where I saw the thing. Should I say the thing?', 3],
    ],
    saw: [
      ['*bursts out* I saw Sergeant Sprocket going DOWN the basement stairs under the Karaoke Hall at 11:43! That is where the breaker box is! And the lights went out right after! Sorry. Sorry for yelling.', 3],
      ['*nods frantically* 11:43, basement stairs, Sergeant Sprocket, flashlight with a red glow. One minute later: blackout. I checked my watch because Blitzen\'s bedtime is 11:45.', 3],
    ],
    who: [
      ['*whispers* I do not want to get anyone in trouble, but Sergeant Sprocket went into the basement right before the blackout, and he says he was singing? You cannot sing in a basement. Can you? Sorry.', 4],
    ],
    accuse: [
      ['*drops the bucket* Me?! I cannot even open the hay bin without help! I do not have a keycard. They will not give me one after the incident with the jingle bells.', 5],
    ],
    secret: [
      ['*bucket goes behind his back* Nothing in the bucket! Nothing about the bucket! Honest-to-Rudolph!', 6],
      ['*sniffles* Okay, the bucket is full of candy canes. I sneak them to Blitzen after bedtime. That is why he has been flying loop-de-loops. Please do not tell Santa. Or Blitzen\'s dentist.', 7],
    ],
    probe: [
      ['I was not at karaoke, I am too shy to sing. But I walked past the hall at 11:43 and saw Sergeant Sprocket heading down to the basement instead of the stage. Weird, right?', 3],
    ],
    pressure: [
      ['*eyes wide* The lights went out at 11:44, one minute after Sergeant Sprocket went down to the basement where the breaker is. I did the math. It was not hard math.', 3],
    ],
    confront: [
      ['*nods so hard his earmuffs slip* Yes! Basement! Breaker box! 11:43! I saw it with both eyes! Sorry, that is the normal number of eyes.', 3],
    ],
    fallback: [
      ['*apologizes to the table* Sorry, I got distracted. What was the question? I am very nervous around detectives. And tables.', 2],
      ['Blitzen says hi. Well, he would if he were here. He likes you. I think. Sorry.', 2],
      ['*fidgets with bucket* I will tell you everything I saw! Just ask about tonight. Please. I want to help.', 3],
    ],
  },
  'Auntie Marzipan': {
    alibi: [
      ['*click, click, click of needles* Front row, dear, from 11:00 to midnight. Somebody has to keep score of who is flat. Mostly everybody.', 1],
      ['Front row. Knitting. Judging. Same as every year, dear. Ask DJ Jingles; I booed his auto-tune politely.', 1],
    ],
    saw: [
      ['*peers over her glasses* I was dreading Sergeant Sprocket\'s "Blue Christmas"; I have heard it before, dear. His slot came up, and nobody went up. Then the lights went out. Also, Gingersnap was in her lit bakery window the whole time.', 2],
      ['I keep a list, dear. 11:45: Sprocket, "Blue Christmas", NO SHOW. Gingersnap: in her window all night, glaring at her ovens. I would never gossip, but I do keep excellent notes.', 2],
    ],
    who: [
      ['I would never gossip, dear. *leans in* But a man who signs up to sing and then disappears right before a blackout? That is not stage fright. That is a plan.', 2],
    ],
    accuse: [
      ['*drops a stitch for the first time in 60 years* Me? Dear, I have not moved from that chair since 11:00. My scarf grew three feet tonight. It is the most reliable alibi at the North Pole.', 3],
    ],
    secret: [
      ['I would never gossip, dear. *pats her knitting* There is nothing to tell. Nothing at all.', 5],
      ['*sighs and lowers her voice* Fine. I write "Elf on the Shelf Talk". Yes, the anonymous gossip column. Please do not print that. I would have to write about myself, and I am very harsh.', 7],
    ],
    probe: [
      ['*sniffs* The karaoke was dreadful as usual, dear. But the strangest act of the night was Sergeant Sprocket\'s, because he never went on. His slot was skipped. I was so relieved I nearly finished a sleeve.', 2],
    ],
    pressure: [
      ['When the lights went out at 11:44, the karaoke machine died mid-whine. Nobody sang after that, dear, and I would know. I have perfect pitch and a perfect memory.', 2],
    ],
    confront: [
      ['*taps her clipboard* Empty stage, dear. Sprocket\'s slot was skipped, right before the lights went out. I wrote it down because I was going to review it in my column.', 2],
    ],
    fallback: [
      ['*knits faster* That is not the sort of question I keep notes on, dear. Ask me about tonight. I keep notes on tonight.', 1],
      ['Would you like a scarf, dear? It is ten feet long and has nowhere to be.', 1],
      ['*adjusts glasses* I notice everything, dear. The trick is asking me about the right thing.', 2],
    ],
  },
};

const FALLBACK_SCRIPT = {
  fallback: [
    ['*stares into the middle distance* I already told you everything I know, detective.', 2],
    ['*shrugs* Ask me something specific. Where I was, what I saw, who I suspect.', 2],
  ],
};

function pickLine(script, cat, n) {
  const lines = script[cat] || script.fallback || FALLBACK_SCRIPT.fallback;
  return cat === 'fallback' ? lines[n % lines.length] : lines[Math.min(n, lines.length - 1)];
}

function suspectReply(name, messages) {
  const users = messages.filter((m) => m.role === 'user').map((m) => m.text);
  const latest = users[users.length - 1] || '';
  const cat = classify(latest);
  const seen = users.slice(0, -1).filter((t) => classify(t) === cat).length;
  const script = SCRIPTS[name] || FALLBACK_SCRIPT;
  const [line, nerves] = pickLine(script, SCRIPTS[name] ? cat : 'fallback', seen);
  return `${line}\n[NERVES:${nerves}]`;
}

// ---------- reveal ----------
const questionsPhrase = (q) => (String(q) === '1' ? 'one question' : `${q} questions`);
const REVEAL_RIGHT = (q) => `Gather round, everyone, gather round! *Santa straightens his belt and twinkles at the detective.*

In just ${questionsPhrase(q)}, this sharp-eyed sleuth saw what the rest of us missed. Sergeant Sprocket told us he was singing "Blue Christmas" at 11:47. But the power was out from 11:44 to 11:50, the karaoke machine was dead, and DJ Jingles and Auntie Marzipan both watched his slot go by with an empty stage.

Young Pip saw him slip down to the basement breaker at 11:43. Gingersnap saw his red-lens flashlight in my kitchen. And those cocoa-dusted boots? Ho ho, Sergeant, brown dust indeed!

All this because Mrs. Claus cut him off at 41 mugs. Sergeant, you will be on dish duty until spring, and your night-light stays on.

Detective, take a bow. The recipe is safe, the cocoa is hot, and Christmas is saved!`;

const WRONG_CLEARED = {
  'DJ Jingles McTinsel': 'Jingles was chained to his booth all night. His only crime is that his famous "live" encore is a recording with the auto-tune cranked to eleven. Sorry, Jingles. The secret is out, and so is the mic.',
  'Gingersnap Pruitt': 'Gingersnap was in her lit bakery the whole time, and Auntie Marzipan saw her there. Her only crime? That prize-winning "family recipe" gingerbread comes from a box mix. Forty blue ribbons, Gingersnap!',
  'Pip Snowberry': 'Pip was out by the stables with his mysterious bucket. And the bucket, it turns out, is full of candy canes he sneaks to Blitzen after bedtime. That explains the loop-de-loops.',
  'Auntie Marzipan': 'Auntie Marzipan never left the front row; her scarf grew three feet tonight. Her only crime is that she writes "Elf on the Shelf Talk", the gossip column we all pretend not to read.',
};

const REVEAL_WRONG = (accused, q) => `Ho ho... oh dear. *Santa sets down his cocoa, very gently.*

Detective, ${questionsPhrase(q)}, and you pointed at ${accused}! ${WRONG_CLEARED[accused] || `${accused} was nowhere near my kitchen, and has an embarrassing secret or two, but no recipe.`}

The real thief was hiding in plain uniform. Sergeant Sprocket swore he was singing "Blue Christmas" at 11:47. But the power was out, the karaoke machine was dead, and the stage was empty; his slot was skipped. Pip saw him heading to the basement breaker at 11:43, and those boots were dusted with cocoa.

Why? Mrs. Claus cut him off at 41 mugs. Sergeant, dish duty until spring.

Chin up, detective. Even Rudolph got lost in the fog once.`;

function revealReply(userText) {
  const right = /\bwas RIGHT\b/.test(userText);
  const accused = (userText.match(/accused (.+?) \(/) || [])[1] || 'the wrong elf';
  const q = (userText.match(/after (\d+) questions?/) || [])[1] || 'a handful of';
  return right ? REVEAL_RIGHT(q) : REVEAL_WRONG(accused, q);
}

// ---------- public API ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function suspectName(system) {
  const known = Object.keys(SCRIPTS).find((n) => system.startsWith(`You are ${n}`));
  if (known) return known;
  const m = system.match(/^You are ([^,\n.]+)/);
  return m ? m[1].trim() : '';
}

/**
 * Same contract as chat() in ai.js: opts { system, messages, maxTokens, effort, purpose }.
 * opts.delayMs (demo-only, optional) overrides the 600-1400ms "thinking" delay.
 */
export async function demoChat(opts = {}) {
  const system = String(opts.system || '');
  const messages = Array.isArray(opts.messages) ? opts.messages : [];
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.text || '';
  let text;
  if (/game master/i.test(system)) text = JSON.stringify(DEMO_CASE);
  else if (/Santa Claus delivering/i.test(system)) text = revealReply(lastUser);
  else if (/^You are /.test(system)) text = suspectReply(suspectName(system), messages);
  else throw new Error('Demo mode does not know how to answer this request.');
  await wait(opts.delayMs ?? 600 + Math.floor(Math.random() * 800));
  return { text, raw: null, model: 'demo', provider: 'demo', cost: 0, inTokens: 0, outTokens: 0, cacheRead: 0 };
}

export function isDemoMode() {
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')) return true;
  } catch { /* no location */ }
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('npn.demo') === '1';
  } catch {
    return false;
  }
}
