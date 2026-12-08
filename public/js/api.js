import { local } from './data/local.js';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection.", 0);
  }
  let data = null;
  try {
    data = await res.json();
  } catch { /* empty or non-JSON body */ }
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status}).`, res.status);
  return data;
}

// What goes to the server: signing in and out, and food/restaurant search. That is all.
// Everything about a person's meals (logging, plans, calendar, settings) is answered by `local`,
// which reads and writes only this device's own storage, so none of it is ever sent anywhere.
export const api = {
  me: () => request('GET', '/api/auth/me'),
  login: (body) => request('POST', '/api/auth/login', body),
  register: (body) => request('POST', '/api/auth/register', body),
  logout: () => request('POST', '/api/auth/logout', {}),

  // One-time move of data an older version kept on the server (see server/routes/legacy.js).
  legacy: () => request('GET', '/api/legacy'),
  deleteLegacy: () => request('DELETE', '/api/legacy'),

  // On this device only.
  plate: (start, end) => local.plate(start, end),
  addFood: (body) => local.addFood(body),
  deleteFood: (id) => local.deleteFood(id),
  addMeal: (body) => local.addMeal(body),
  addMealSpan: (body) => local.addMealSpan(body),
  deleteMeal: (id) => local.deleteMeal(id),
  eatMealItem: (id, body) => local.eatMealItem(id, body),
  settings: () => local.settings(),
  saveSettings: (body) => local.saveSettings(body),
  labels: () => local.labels(),
  saveLabel: (id, body) => local.saveLabel(id, body),
  removeLabel: (id) => local.removeLabel(id),
  customFoods: () => local.customFoods(),
  rememberCustomFood: (body) => local.rememberCustomFood(body),
  saveCustomFood: (id, body) => local.saveCustomFood(id, body),
  removeCustomFood: (id) => local.removeCustomFood(id),
  calendar: (start, end, tz) => local.calendar(start, end, tz),
  day: (start, end) => local.day(start, end),

  // Sends only the words you searched for (to USDA, through the server, which holds the API key).
  lookup: (q, brand) =>
    request('GET', `/api/lookup?q=${encodeURIComponent(q)}${brand ? `&brand=${encodeURIComponent(brand)}` : ''}`),
  portions: (fdcId) => request('GET', `/api/lookup/portions/${fdcId}`),
};
