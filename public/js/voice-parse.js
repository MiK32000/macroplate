import { findChain } from './chains.js';
import { ALIASES, PRESETS, UNITS, servingFor } from './foods.js';

// Turns a spoken or typed sentence into a draft of what to log or plan:
//
//   "I had two eggs and toast for breakfast"            -> eaten, breakfast, [eggs 100 g, bread 60 g]
//   "plan chicken and rice for dinner tomorrow at 6:30" -> planned, dinner, tomorrow 6:30 pm
//   "lunch every weekday: a Big Mac from McDonald's"    -> planned, repeating Mon-Fri, brand McDonald's
//
// Pure functions with no browser APIs, so it is easy to test. It is deliberately simple: the
// app shows the result for review before anything is saved, so a miss is cheap to fix.

const MEAL_TIMES = { breakfast: [8, 0], brunch: [10, 30], lunch: [12, 30], snack: [15, 30], dinner: [18, 30], supper: [18, 30], dessert: [20, 0] };
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_RE = '(sun|mon|tues|wednes|thurs|fri|satur)day';

const NUM_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
};
const ONES = 'one|two|three|four|five|six|seven|eight|nine';
const NUM_WORD_RE = Object.keys(NUM_WORDS).join('|');

const UNIT_ALIASES = {
  g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g', kg: 'kg', kgs: 'kg', kilogram: 'kg', kilograms: 'kg',
  oz: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  cup: 'cup', cups: 'cup', glass: 'cup', glasses: 'cup',
  tbsp: 'tbsp', tbsps: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  slice: 'piece', slices: 'piece', piece: 'piece', pieces: 'piece', strip: 'piece', strips: 'piece', stick: 'piece', sticks: 'piece',
  serving: 'serving', servings: 'serving', portion: 'serving', portions: 'serving', bowl: 'serving', bowls: 'serving',
  plate: 'serving', plates: 'serving', bottle: 'serving', bottles: 'serving', can: 'serving', cans: 'serving',
  handful: 'serving', handfuls: 'serving', scoop: 'serving', scoops: 'serving',
};
const UNIT_RE = Object.keys(UNIT_ALIASES).sort((a, b) => b.length - a.length).join('|');
const SIZE_FACTOR = { small: 0.75, medium: 1, large: 1.3, jumbo: 1.5, 'extra large': 1.5, 'extra-large': 1.5 };

const COMPOUNDS = [
  'mac and cheese', 'mac & cheese', 'peanut butter and jelly', 'pb and j', 'fish and chips', 'rice and beans', 'bread and butter',
  'ham and cheese', 'chips and salsa', 'chips and guac', 'surf and turf', 'half and half', 'cookies and cream', 'salt and pepper',
];

/* --------------------------------------------------------------- dates */

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Reads "6:30 pm", "at 6", "7 o'clock", "noon". Returns { hour, minute, meridiem } or null. */
function readTime(m) {
  if (m.noon) return { hour: m.noon === 'midnight' ? 0 : 12, minute: 0, meridiem: 'exact' };
  return { hour: Number(m.hour), minute: Number(m.minute ?? 0), meridiem: m.meridiem ? m.meridiem.replace(/\./g, '')[0] === 'p' ? 'pm' : 'am' : null };
}

function extractTime(t) {
  const patterns = [
    [/\b(?:at |around |by |@ ?)?(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?(?!\w)/, (m) => ({ hour: m[1], minute: m[2], meridiem: m[3] })],
    [/\b(?:at|around|by|@)\s+(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)(?!\w)/, (m) => ({ hour: m[1], meridiem: m[2] })],
    [/\b(\d{1,2})\s*o'?clock\b/, (m) => ({ hour: m[1] })],
    [/\b(?:at|around|by|@)\s+(\d{1,2})\b(?!\s*(?:g|gram|grams|oz|ounce|ounces|cup|cups|%|minutes|min)\b)/, (m) => ({ hour: m[1] })],
    [/\b(?:at |around |by )?(noon|midday|midnight)\b/, (m) => ({ noon: m[1] === 'midnight' ? 'midnight' : 'noon' })],
  ];
  for (const [re, pick] of patterns) {
    const m = re.exec(t);
    if (!m) continue;
    const time = readTime(pick(m));
    if (!time.noon && (time.hour > 24 || time.minute > 59)) continue;
    return { time, text: t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length) };
  }
  return { time: null, text: t };
}

/** 12-hour clock to 24-hour, guessing am/pm from the meal when it was not said. */
function to24({ hour, minute, meridiem }, meal) {
  let h = hour;
  if (meridiem === 'exact') return [h, minute];
  if (meridiem === 'pm') { if (h < 12) h += 12; } else if (meridiem === 'am') { if (h === 12) h = 0; } else if (h <= 12 && h !== 0) {
    if (h === 12 || meal === 'breakfast' || meal === 'brunch') h = hour; // noon, or a morning meal: as said
    else if (meal === 'lunch') h = h <= 5 ? h + 12 : h;
    else if (meal === 'dinner' || meal === 'supper' || meal === 'dessert') h = h < 12 ? h + 12 : h;
    else if (meal === 'snack') h = h <= 8 ? h + 12 : h;
    else h = h <= 6 ? h + 12 : h;
  }
  return [h % 24, minute];
}

/* -------------------------------------------------------------- phrases */

function cut(t, re) {
  const m = re.exec(t);
  if (!m) return { match: null, text: t };
  return { match: m, text: t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length) };
}

function extractRepeat(t) {
  let text = t;
  let days = null;
  let span = null;
  const tryDays = (re, set) => {
    const r = cut(text, re);
    if (r.match) { days = set(r.match); text = r.text; }
  };
  tryDays(/\b(?:every ?day|everyday|daily|each day|every single day|all week)\b/, () => new Set([0, 1, 2, 3, 4, 5, 6]));
  if (!days) tryDays(/\b(?:every weekday|each weekday|on weekdays|weekdays|monday (?:through|to|-) friday)\b/, () => new Set([1, 2, 3, 4, 5]));
  if (!days) tryDays(/\b(?:every weekend|on weekends|weekends)\b/, () => new Set([0, 6]));
  if (!days) tryDays(new RegExp(`\\bevery ${DAY_RE}s?\\b`), (m) => new Set([WEEKDAYS.findIndex((d) => d.startsWith(m[1]))]));
  if (!days) return { repeat: null, text };

  const length = cut(text, new RegExp(`\\bfor (?:the )?(?:next )?(\\d+|${ONES}|a|an) (day|days|week|weeks)\\b`));
  if (length.match) {
    const raw = length.match[1];
    const n = /^\d+$/.test(raw) ? Number(raw) : (NUM_WORDS[raw] ?? 1);
    span = /week/.test(length.match[2]) ? n * 7 : n;
    text = length.text;
  } else {
    const named = cut(text, /\b(?:for the week|for a week|this week)\b/);
    if (named.match) { span = 7; text = named.text; }
    const month = cut(text, /\b(?:for the month|for a month)\b/);
    if (month.match) { span = 30; text = month.text; }
  }
  return { repeat: { days, spanDays: Math.min(Math.max(span ?? 7, 1), 120) }, text };
}

/* ------------------------------------------------------------ the parser */

const PLAN_CUE = /\b(plan(?:ning|ned)?|schedule[sd]?|remind me|i'?ll (?:have|eat|get|grab|make)|i will (?:have|eat|get)|i'?m (?:going|gonna)(?: to)? (?:have|eat|get)|going to (?:have|eat)|gonna (?:have|eat)|will be having|want to (?:have|eat)|for tomorrow|tomorrow|next (?:sun|mon|tues|wednes|thurs|fri|satur)day)\b/;
const PAST_CUE = /\b(i had|i ate|i've had|i have had|just had|just ate|ate|had|eaten|drank|finished|yesterday|last night)\b/;

/** What to remove from the sentence so only the foods are left. */
const STRIP = [
  /\b(?:hey|ok|okay|um|uh|so|please|can you|could you|i want to|i would like to|i'd like to|let's|lets)\b/g,
  /\b(?:i(?:'ve| have)?(?: just)? (?:had|ate|eaten|drank)|just had|just ate|i(?:'ll| will) (?:have|eat|get|grab|make)|i(?:'m| am) (?:going|gonna)(?: to)? (?:have|eat|get)|going to (?:have|eat)|gonna (?:have|eat)|will be having|want to (?:have|eat))\b/g,
  /\b(?:add|log|record|track|enter|put|set|plan|planning|planned|schedule|scheduled|remind me(?: to eat)?)\b/g,
  /\b(?:to |into |in |on )?(?:my )?(?:meal )?(?:plan|log|diary|intake|tracker)\b/g,
  /\bfor me\b/g,
];

const MODIFIERS = new Set(['grilled', 'fried', 'baked', 'boiled', 'scrambled', 'roasted', 'roast', 'plain', 'fresh', 'cooked', 'steamed', 'whole', 'raw', 'hot', 'cold', 'some', 'of', 'the', 'my', 'more', 'another', 'extra', 'small', 'medium', 'large', 'jumbo', 'a', 'an']);
const HEAD_WORDS = new Set(['sandwich', 'burger', 'hamburger', 'cheeseburger', 'wrap', 'burrito', 'taco', 'soup', 'stew', 'pie', 'cake', 'cookie', 'sauce', 'smoothie', 'shake', 'latte', 'juice', 'pancake', 'waffle', 'muffin', 'sub', 'bowl']);

const stem = (w) => {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(ses|xes|zes|ches|shes|oes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
};
const words = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem);

// One entry per name a preset can be called by.
const INDEX = PRESETS.flatMap((preset) => {
  const names = new Set([preset.name.toLowerCase(), ...(ALIASES[preset.id] ?? [])]);
  return [...names].map((alias) => ({ preset, tokens: words(alias) }));
});

/** The built-in food a phrase means, or null when it is something else ("chicken sandwich"). */
export function matchPreset(phrase) {
  const w = words(phrase).filter((x) => !MODIFIERS.has(x));
  if (!w.length) return null;
  const last = w[w.length - 1];
  let best = null;
  for (const entry of INDEX) {
    const { tokens } = entry;
    let at = -1;
    for (let i = 0; i + tokens.length <= w.length; i++) {
      if (tokens.every((tok, k) => w[i + k] === tok)) { at = i; break; }
    }
    if (at < 0) continue;
    const coverage = tokens.length / w.length;
    if (coverage < 0.75) continue;
    if (HEAD_WORDS.has(last) && tokens[tokens.length - 1] !== last) continue;
    const score = coverage * 100 + tokens.join(' ').length + at / 100;
    if (!best || score > best.score) best = { preset: entry.preset, score };
  }
  return best?.preset ?? null;
}

function takeQuantity(s) {
  let m;
  if ((m = s.match(/^(\d+)\s+and\s+a\s+half\b\s*/))) return [Number(m[1]) + 0.5, s.slice(m[0].length)];
  if ((m = s.match(/^(\d+)\s*\/\s*(\d+)\b\s*/))) return [Number(m[1]) / Number(m[2]), s.slice(m[0].length)];
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:x\s*)?/))) return [Number(m[1]), s.slice(m[0].length)];
  if ((m = s.match(/^(?:a\s+)?couple(?:\s+of)?\b\s*/))) return [2, s.slice(m[0].length)];
  if ((m = s.match(/^(?:a\s+)?few\b\s*/))) return [3, s.slice(m[0].length)];
  if ((m = s.match(/^(?:a\s+)?dozen(?:\s+of)?\b\s*/))) return [12, s.slice(m[0].length)];
  if ((m = s.match(/^(?:one\s+)?half\b(?:\s+an?\b)?(?:\s+of)?\s*/))) return [0.5, s.slice(m[0].length)];
  if ((m = s.match(new RegExp(`^(twenty|thirty|forty|fifty|sixty)[- ](${ONES})\\b\\s*`)))) return [NUM_WORDS[m[1]] + NUM_WORDS[m[2]], s.slice(m[0].length)];
  if ((m = s.match(new RegExp(`^(${NUM_WORD_RE})\\b\\s*`)))) return [NUM_WORDS[m[1]], s.slice(m[0].length)];
  if ((m = s.match(/^(?:an?)\s+/))) return [1, s.slice(m[0].length)];
  return [null, s];
}

function gramsFor(preset, quantity, unit, size, settings) {
  const q = quantity ?? 1;
  const u = UNITS[preset.id] ?? {};
  const serving = servingFor(preset, settings);
  const tenth = (n) => Math.round(n * 10) / 10;
  if (unit === 'g') return q;
  if (unit === 'kg') return q * 1000;
  if (unit === 'oz') return tenth(q * 28.35);
  if (unit === 'lb') return tenth(q * 453.6);
  let each;
  if (unit === 'cup') each = u.cup ?? serving;
  else if (unit === 'tbsp') each = u.tbsp ?? 15;
  else if (unit === 'tsp') each = (u.tbsp ?? 15) / 3;
  else if (unit === 'piece') each = u.piece ?? serving;
  else if (unit === 'serving') each = serving;
  else each = quantity !== null && u.piece ? u.piece : serving; // "two eggs" counts pieces; plain "chicken" is a serving
  const sized = (unit === 'piece' || !unit) && size ? SIZE_FACTOR[size] ?? 1 : 1;
  return Math.max(1, Math.round(q * each * sized * 10) / 10);
}

function parseChunk(raw, settings) {
  let s = raw.replace(/_/g, ' ').trim().replace(/^[\s:.-]+|[\s:.-]+$/g, '');
  s = s.replace(/^(?:also|then|and|plus|some|the|my)\s+/, '');
  if (!s) return null;
  const heard = s;

  let [quantity, rest] = takeQuantity(s);
  let size = null;
  const sizeMatch = rest.match(/^(small|medium|large|extra[- ]large|jumbo)\b\s*/);
  if (sizeMatch) { size = sizeMatch[1]; rest = rest.slice(sizeMatch[0].length); }
  let unit = null;
  const unitMatch = rest.match(new RegExp(`^(${UNIT_RE})\\b\\.?\\s*(?:of\\s+)?`));
  if (unitMatch && rest.length > unitMatch[0].length) { unit = UNIT_ALIASES[unitMatch[1]]; rest = rest.slice(unitMatch[0].length); }
  rest = rest.replace(/^(?:of|some|the|my|more|another|extra)\s+/, '').replace(/\s+(?:for|please)$/, '').trim();

  let brand = null;
  const chain = findChain(rest);
  if (chain) {
    brand = chain.chain.name;
    rest = (rest.slice(0, chain.index) + rest.slice(chain.index + chain.length)).replace(/\s+/g, ' ').replace(/^['s\s]+/, '').trim();
  }
  if (!rest && !brand) return null;

  const preset = rest ? matchPreset(rest) : null;
  return {
    heard,
    phrase: rest,
    quantity,
    unit,
    size,
    brand,
    preset,
    grams: preset ? gramsFor(preset, quantity, unit, size, settings) : null,
  };
}

/**
 * @param {string} input what was said or typed
 * @param {{ now?: Date, settings?: object }} options
 */
export function parseVoice(input, { now = new Date(), settings = {} } = {}) {
  let t = String(input ?? '').replace(/[‘’]/g, "'").replace(/[“”"]/g, ' ')
    .replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/¾/g, ' 3/4 ')
    .replace(/\s+/g, ' ').trim().toLowerCase();
  const warnings = [];

  // Meal word
  const mealCut = cut(t, /\b(?:for |as |my )?(breakfast|brunch|lunch|dinner|supper|snack|dessert)\b:?/);
  const meal = mealCut.match ? mealCut.match[1] : null;
  const mealName = meal ? meal[0].toUpperCase() + meal.slice(1) : null;
  t = mealCut.text;

  // Repeat span ("every weekday", "daily for 5 days")
  const rep = extractRepeat(t);
  t = rep.text;

  // Time of day
  const timeCut = extractTime(t);
  t = timeCut.text;

  // Intent cues (read before the words are stripped away)
  const planCue = Boolean(rep.repeat) || PLAN_CUE.test(input.toLowerCase().replace(/[‘’]/g, "'"));
  const pastCue = !planCue && PAST_CUE.test(t);
  let intent = planCue ? 'plan' : pastCue ? 'eaten' : null;

  // Day
  let dayOffset = null;
  let dayPart = null;
  let dayWord = false;
  const dayRules = [
    [/\bday after tomorrow\b/, () => 2],
    [/\btomorrow\b/, () => 1],
    [/\byesterday\b/, () => -1],
    [/\blast night\b/, () => { dayPart = [20, 0]; return -1; }],
    [/\bthis morning\b/, () => { dayPart = [8, 0]; return 0; }],
    [/\bthis afternoon\b/, () => { dayPart = [15, 0]; return 0; }],
    [/\b(?:this evening|tonight)\b/, () => { dayPart = [19, 0]; return 0; }],
    [/\btoday\b/, () => 0],
    [new RegExp(`\\b(?:on |next |this |coming )?${DAY_RE}\\b`), (m) => {
      const target = WEEKDAYS.findIndex((d) => d.startsWith(m[1]));
      const ahead = ((target - now.getDay() + 7) % 7) || 7;
      return intent === 'eaten' ? ahead - 7 : ahead;
    }],
  ];
  for (const [re, offset] of dayRules) {
    const r = cut(t, re);
    if (!r.match) continue;
    dayOffset = offset(r.match);
    dayWord = true;
    t = r.text;
    break;
  }

  // When
  let when;
  const day = addDays(startOfDay(now), dayOffset ?? 0);
  const clock = timeCut.time ? to24(timeCut.time, meal) : dayPart ?? (meal ? MEAL_TIMES[meal] : null);
  if (clock) {
    when = new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock[0], clock[1]);
  } else if ((dayOffset ?? 0) === 0) {
    when = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
  } else {
    when = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12, 0);
  }

  if (!intent) intent = when.getTime() > now.getTime() + 10 * 60_000 ? 'plan' : 'eaten';
  if (intent === 'eaten' && when.getTime() > now.getTime() + 10 * 60_000 && !dayWord) when = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
  if (intent === 'plan' && !dayWord && when.getTime() < now.getTime() - 5 * 60_000) {
    when = new Date(when.getFullYear(), when.getMonth(), when.getDate() + 1, when.getHours(), when.getMinutes()); // same time tomorrow
  }

  // The foods
  let rest = t;
  let sharedBrand = null;
  {
    const chain = findChain(rest);
    if (chain) {
      const before = rest.slice(0, chain.index).replace(/\s+$/, '');
      const pre = before.match(/\b(?:from|at|in)$/);
      if (pre) {
        sharedBrand = chain.chain.name;
        rest = (before.slice(0, before.length - pre[0].length) + ' ' + rest.slice(chain.index + chain.length)).trim();
      }
    }
  }
  for (const re of STRIP) rest = rest.replace(re, ' ');
  for (const phrase of COMPOUNDS) rest = rest.split(phrase).join(phrase.replace(/ /g, '_'));
  rest = rest.replace(/[.!?]+/g, ',');
  const chunks = rest.split(/\s*(?:,|;|\band\b|\bwith\b|\bplus\b|\bthen\b|\balong with\b|\bas well as\b|&)\s*/).map((c) => c.trim()).filter(Boolean);

  const items = [];
  for (const chunk of chunks) {
    const item = parseChunk(chunk, settings);
    if (!item) continue;
    if (sharedBrand && !item.brand) item.brand = sharedBrand;
    items.push(item);
  }
  // A single restaurant named for the whole meal also covers restaurant-only items ("a Big Mac").
  const named = new Set(items.map((i) => i.brand).filter(Boolean));
  if (named.size === 1) {
    const only = [...named][0];
    for (const item of items) if (!item.brand && !item.preset) item.brand = only;
  }
  items.forEach((item, i) => { item.id = `i${i + 1}`; });
  if (!items.length) warnings.push('I did not catch any foods.');

  return {
    text: String(input ?? '').trim(),
    intent,
    when,
    dayWord,
    meal: mealName,
    repeat: rep.repeat ? { days: [...rep.repeat.days].sort(), spanDays: rep.repeat.spanDays } : null,
    items,
    warnings,
  };
}

/** A few phrases to show as examples (and to try). */
export const VOICE_EXAMPLES = [
  'I had two eggs and toast for breakfast',
  'Plan chicken and rice for dinner tomorrow at 6:30 pm',
  'Lunch every weekday: a Big Mac from McDonald\'s',
];
