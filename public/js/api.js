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

export const api = {
  me: () => request('GET', '/api/auth/me'),
  login: (body) => request('POST', '/api/auth/login', body),
  register: (body) => request('POST', '/api/auth/register', body),
  logout: () => request('POST', '/api/auth/logout', {}),
  plate: (start, end) => request('GET', `/api/plate?start=${start}&end=${end}`),
  addFood: (body) => request('POST', '/api/foods', body),
  deleteFood: (id) => request('DELETE', `/api/foods/${id}`),
  addMeal: (body) => request('POST', '/api/meals', body),
  addMealSpan: (body) => request('POST', '/api/meals/bulk', body),
  settings: () => request('GET', '/api/settings'),
  saveSettings: (body) => request('PUT', '/api/settings', body),
  calendar: (start, end, tz) =>
    request('GET', `/api/calendar?start=${start}&end=${end}&tz=${encodeURIComponent(tz)}`),
  day: (start, end) => request('GET', `/api/day?start=${start}&end=${end}`),
  lookup: (q, brand) =>
    request('GET', `/api/lookup?q=${encodeURIComponent(q)}${brand ? `&brand=${encodeURIComponent(brand)}` : ''}`),
  portions: (fdcId) => request('GET', `/api/lookup/portions/${fdcId}`),
  deleteMeal: (id) => request('DELETE', `/api/meals/${id}`),
};
