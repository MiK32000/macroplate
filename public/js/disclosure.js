// What MacroPlate says about its nutrition numbers: they are estimates, and where they come from.
// One place for the wording: Settings ("About the numbers") shows all of it, and the plate totals and the
// restaurant picker carry the short lines. The home page's fine print says the same in its own words
// (a test keeps the essentials in step). Plain module (no browser APIs).
//
// The USDA key is only ever mentioned, never shown: it lives in the server's environment and the browser asks
// our server, never USDA.

export const ESTIMATE_SHORT = 'All nutrition numbers are estimates.';

/** The short line for screens that show food numbers. */
export const SOURCE_SHORT = 'All nutrition numbers are estimates, mostly from USDA FoodData Central.';

export const ABOUT_NUMBERS = [
  {
    lead: 'Estimates, not measurements.',
    text: 'Calories, macros, vitamins and minerals are typical values for a typical serving. Brands, recipes, sizes and cooking change the real amounts, so use the totals as a guide. They are not medical or dietary advice.',
  },
  {
    lead: 'Built-in foods:',
    text: 'typical values from USDA FoodData Central (the U.S. Department of Agriculture’s free, public food database), mostly its SR Legacy data.',
  },
  {
    lead: 'Restaurant and packaged-food search:',
    text: 'also USDA FoodData Central. MacroPlate’s server asks the FoodData Central API for it with its own API key, which stays on the server and is never sent to your device. Only the words you searched for go to USDA. Restaurant entries can be years old.',
  },
  {
    lead: 'Foods you update from a label:',
    text: 'the numbers printed on your package, as read from your photo and checked by you.',
  },
  {
    lead: 'Foods you add yourself:',
    text: 'the numbers you typed.',
  },
];
