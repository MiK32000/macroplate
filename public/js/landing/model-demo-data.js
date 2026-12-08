import { offsetOf, wrap } from '../carousel-math.js';
import { MODEL_CHOICES, MODEL_GROUPS } from '../model-choices.js';

// What the home page's look-picker demo plays: four foods a person might add themselves, each with the look
// that suits it, and the route the demo takes the ring along to get there. No screen needed, so it is tested.

/** `button` is the wording of the "Try a food" button on the page (a test keeps the page in step with this). */
export const EXAMPLES = [
  { button: 'Grandma’s lasagna', name: 'Grandma’s lasagna', look: 'pasta' },
  { button: 'Chicken burrito', name: 'Chicken burrito', look: 'wrap' },
  { button: 'Mango smoothie', name: 'Mango smoothie', look: 'oj' },
  { button: 'Dad’s chili', name: 'Dad’s chili', look: 'soup' },
];

/** The most arrow presses the demo makes in a row before it jumps with a group chip instead. */
const MOST_KEYS = 4;

/**
 * How a person would turn the ring from look number `from` to look number `to`: a list of steps, each
 * `{ key: -1 }` (left arrow), `{ key: 1 }` (right arrow) or `{ chip: n }` (the n-th group chip, which jumps to
 * the start of that group). A short way round (the ring loops, so the last look is one step left of the first)
 * is only arrow presses; a long way starts with the group chip whose first look is nearest the target.
 */
export function routeTo(from, to, choices = MODEL_CHOICES, groups = MODEL_GROUPS) {
  const keys = (a, b) => {
    const d = Math.round(offsetOf(wrap(b, choices.length), wrap(a, choices.length), choices.length));
    return Array.from({ length: Math.abs(d) }, () => ({ key: Math.sign(d) }));
  };
  if (from === to) return [];
  const direct = keys(from, to);
  if (direct.length <= MOST_KEYS) return direct;
  let group = 0;
  let fewest = Infinity;
  groups.forEach((g, i) => {
    const needed = keys(g.start, to).length;
    if (needed < fewest) { fewest = needed; group = i; }
  });
  return [{ chip: group }, ...keys(groups[group].start, to)];
}

/** The ring position of an example's look. */
export const lookIndex = (example) => MODEL_CHOICES.findIndex((c) => c.id === example.look);
