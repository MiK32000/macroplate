import { CATEGORY_META } from './foods.js';

export const pad = (n) => String(n).padStart(2, '0');
export const toLocalInput = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const sameDay = (a, b) => dayKey(a) === dayKey(b);
/** Is this planned meal for the current day? (Those can be confirmed as eaten.) */
export const isTodaysMeal = (meal) => sameDay(new Date(meal.scheduledAt), new Date());
/** The time of day as "HH:MM", the format of a time input. */
export const toTimeInput = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const timeLabel = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const num = (n) => Math.round(n).toLocaleString();
export const kcal = (n) => `${num(n)} kcal`;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "2 slices (214 g)" when the amount was chosen in a familiar unit, else "150 g". */
export const amountLabel = (food) => {
  const grams = `${Math.round(food.grams * 10) / 10} g`;
  return food.portion ? `${food.portion} (${grams})` : grams;
};
export const colorOf = (item) => item?.color || CATEGORY_META[item?.category]?.color || '#c9b79c';

export function whenLabel(ts) {
  const date = new Date(ts);
  const days = Math.round((startOfDay(date) - startOfDay(new Date())) / 86_400_000);
  if (days === 0) return `Today at ${timeLabel(ts)}`;
  if (days === 1) return `Tomorrow at ${timeLabel(ts)}`;
  return `${date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} at ${timeLabel(ts)}`;
}

export function untilLabel(ts) {
  const minutes = Math.max(0, Math.round((ts - Date.now()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  return `in ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

let toastTimer = 0;
export function toast(message, isError = false) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  el.className = isError ? 'toast show error' : 'toast show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

/** Calories from macros: protein and carbs 4 kcal/g, fat 9 kcal/g. */
export function energySplit({ protein, carbs, fat }) {
  const p = protein * 4;
  const c = carbs * 4;
  const f = fat * 9;
  const total = p + c + f || 1;
  return { protein: p / total, carbs: c / total, fat: f / total };
}
