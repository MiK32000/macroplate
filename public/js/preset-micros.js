// Vitamins and minerals per 100 g of each built-in food (see foods.js), in the order of
// NUTRIENTS in nutrients.js:
//   [vitA µg, vitC mg, vitD µg, vitE mg, vitK µg, B1 mg, B2 mg, B3 mg, B6 mg, folate µg,
//    B12 µg, calcium mg, iron mg, magnesium mg, potassium mg, zinc mg, sodium mg]
//
// Source: USDA FoodData Central, SR Legacy (public domain), the entry named after each row,
// chosen to match the calories and macros in foods.js. `null` means the entry does not list
// that nutrient (unknown, not zero). A food with `null` instead of a list has no vitamin data yet.
// Food as eaten varies, so these are typical values.

export const PRESET_MICROS = {
  chicken: [6, 0, 0.1, 0.27, 0.3, 0.07, 0.114, 13.7, 0.6, 4, 0.34, 15, 1.04, 29, 256, 1, 74], // 171477 Chicken, broilers or fryers, breast, meat only, cooked, roasted
  steak: [0, 0, 0.2, 0.44, 1.6, 0.073, 0.13, 7.18, 0.564, 8, 1.59, 20, 1.73, 22, 336, 4.87, 56], // 168727 Beef, top sirloin, steak, separable lean and fat, trimmed to 1/8" fat, all grades, cooked, broiled
  salmon: [69, 3.7, 13.1, 1.14, 0.1, 0.34, 0.135, 8.04, 0.647, 34, 2.8, 15, 0.34, 30, 384, 0.43, 61], // 175168 Fish, salmon, Atlantic, farmed, cooked, dry heat
  eggs: [160, 0, 2, 1.05, 0.3, 0.04, 0.457, 0.075, 0.17, 47, 0.89, 56, 1.75, 12, 138, 1.29, 142], // 171287 Egg, whole, raw, fresh
  rice: [0, 0, 0, 0.04, 0, 0.163, 0.013, 1.48, 0.093, 97, 0, 10, 1.2, 12, 35, 0.49, 1], // 168878 Rice, white, long-grain, regular, enriched, cooked
  pasta: [0, 0, 0, 0.06, 0, 0.274, 0.136, 1.69, 0.049, 119, 0, 7, 1.28, 18, 44, 0.51, 1], // 169737 Pasta, cooked, enriched, without added salt
  bread: [0, 0, 0, 0.22, 0.2, 0.533, 0.243, 4.78, 0.087, 171, 0, 144, 3.61, 23, 126, 0.74, 490], // 174924 Bread, white, commercially prepared (includes soft bread crumbs)
  broccoli: [77, 64.9, 0, 1.45, 141, 0.063, 0.123, 0.553, 0.2, 108, 0, 40, 0.67, 21, 293, 0.45, 41], // 169967 Broccoli, cooked, boiled, drained, without salt
  salad: [370, 9.2, 0, 0.22, 126, 0.07, 0.08, 0.375, 0.09, 38, 0, 36, 0.86, 13, 194, 0.18, 28], // 169249 Lettuce, green leaf, raw
  carrots: [852, 3.6, 0, 1.03, 13.7, 0.066, 0.044, 0.645, 0.153, 14, 0, 30, 0.34, 10, 235, 0.2, 58], // 170394 Carrots, cooked, boiled, drained, without salt
  sweetpot: [961, 19.6, 0, 0.71, 2.3, 0.107, 0.106, 1.49, 0.286, 6, 0, 38, 0.69, 27, 475, 0.32, 36], // 168483 Sweet potato, cooked, baked in skin, flesh, without salt
  potato: [1, 9.6, 0, 0.04, 2, 0.064, 0.048, 1.41, 0.311, 28, 0, 15, 1.08, 28, 535, 0.36, 10], // 170093 Potatoes, baked, flesh and skin, without salt
  apple: [3, 4.6, 0, 0.18, 2.2, 0.017, 0.026, 0.091, 0.041, 3, 0, 6, 0.12, 5, 107, 0.04, 1], // 171688 Apples, raw, with skin
  banana: [3, 8.7, 0, 0.1, 0.5, 0.031, 0.073, 0.665, 0.367, 20, 0, 5, 0.26, 27, 358, 0.15, 1], // 173944 Bananas, raw
  orange: [11, 53.2, 0, 0.18, 0, 0.087, 0.04, 0.282, 0.06, 30, 0, 40, 0.1, 10, 181, 0.07, 0], // 169097 Oranges, raw, all commercial varieties
  berries: [3, 9.7, 0, 0.57, 19.3, 0.037, 0.041, 0.418, 0.052, 6, 0, 6, 0.28, 6, 77, 0.16, 1], // 171711 Blueberries, raw
  cheddar: [337, 0, 0.6, 0.71, 2.4, 0.029, 0.428, 0.059, 0.066, 27, 1.1, 710, 0.14, 27, 76, 3.64, 653], // 173414 Cheese, cheddar
  yogurt: [1, 0, 0, 0.01, 0, 0.023, 0.278, 0.208, 0.063, 7, 0.75, 110, 0.07, 11, 141, 0.52, 36], // 170894 Yogurt, Greek, plain, nonfat
  oats: [0, 0, 0, 0.08, 0.3, 0.076, 0.016, 0.225, 0.005, 6, 0, 9, 0.9, 27, 70, 1, 4], // 173905 Cereals, oats, regular and quick, unenriched, cooked with water (includes boiling and microwaving), without salt
  beans: [0, 0, 0, 0.87, 3.3, 0.244, 0.059, 0.505, 0.069, 149, 0, 27, 2.1, 70, 355, 1.12, 1], // 173735 Beans, black, mature seeds, cooked, boiled, without salt
  donut: [5, 1.2, 0.1, 1.43, 11.5, 0.312, 0.185, 2.61, 0.037, 155, 0.11, 101, 2.38, 17, 102, 0.61, 316], // 172758 Doughnuts, yeast-leavened, glazed, enriched (includes honey buns)
  milk: [46, 0, 1.3, 0.07, 0.3, 0.046, 0.169, 0.089, 0.036, 5, 0.45, 113, 0.03, 10, 132, 0.37, 43], // 171265 Milk, whole, 3.25% milkfat, with added vitamin D
  avocado: [7, 10, 0, 2.07, 21, 0.067, 0.13, 1.74, 0.257, 81, 0, 12, 0.55, 29, 485, 0.64, 7], // 171705 Avocados, raw, all commercial varieties
  pbutter: [0, 0, 0, 9.1, 0.3, 0.15, 0.192, 13.1, 0.441, 87, 0, 49, 1.74, 168, 558, 2.51, 426], // 174266 Peanut butter, smooth style, with salt
  tuna: [null, 0, null, null, null, 0.032, 0.074, 13.3, 0.35, 4, 2.99, 11, 1.53, 27, 237, 0.77, 50], // 171986 Fish, tuna, light, canned in water, without salt, drained solids
  bacon: [11, 0, 1, 0.31, 0.1, 0.404, 0.264, 11.1, 0.349, 2, 1.23, 11, 1.44, 33, 565, 3.5, 1717], // 167712 Pork, cured, bacon, cooked, broiled, pan-fried or roasted (sodium is the regular bacon value, 1717 mg; the listing found is the reduced-sodium one)
  pizza: [66, 1.2, 0, 1.01, 6.6, 0.211, 0.258, 2.2, 0.083, 65, 0.78, 179, 2.27, 23, 152, 1.32, 447], // 170317 Pizza, cheese topping, regular crust, frozen, cooked
  fries: [0, 4.7, 0, 1.67, 11.2, 0.17, 0.039, 3, 0.372, 30, 0, 18, 0.81, 35, 579, 0.5, 210], // 170698 Fast foods, potato, french fried in vegetable oil
  cereal: null,  // not looked up yet
  almonds: [0, 0, 0, 25.63, 0, 0.205, 1.138, 3.618, 0.137, 44, 0, 269, 3.71, 270, 733, 3.12, 1], // Nuts, almonds, raw (SR Legacy values, entered by hand)
  chocolate: [2, null, null, 0.59, 7.3, 0.034, 0.078, 1.05, 0.038, null, 0.28, 73, 11.9, 228, 715, 3.31, 20], // 170273 Chocolate, dark, 70-85% cacao solids
  icecream: [118, 0.6, 0.2, 0.3, 0.3, 0.041, 0.24, 0.116, 0.048, 5, 0.39, 128, 0.09, 14, 199, 0.69, 80], // 167575 Ice creams, vanilla
  cola: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0.02, 0, 5, 0.09, 3], // 174852 Beverages, carbonated, cola, regular
  oj: [10, 50, 0, 0.04, 0.1, 0.09, 0.03, 0.4, 0.04, 30, 0, 11, 0.2, 11, 200, 0.05, 1], // 169098 Orange juice, raw
  coffee: [0, 0, 0, 0.01, 0.1, 0.014, 0.076, 0.191, 0.001, 2, 0, 2, 0.01, 3, 49, 0.02, 2], // 171890 Beverages, coffee, brewed, prepared with tap water
  hummus: null,  // not looked up yet
  tofu: [null, 0.2, 0, null, null, 0.158, 0.102, 0.381, 0.092, 29, 0, 683, 2.66, 58, 237, 1.57, 14], // 172475 Tofu, raw, firm, prepared with calcium sulfate
  shrimp: [null, null, null, null, null, null, null, null, null, null, null, 70, 0.51, 39, 259, 1.64, 111], // 175180 Crustaceans, shrimp, cooked
  cottage: [37, 0, 0.1, 0.08, 0, 0.027, 0.163, 0.099, 0.046, 12, 0.43, 83, 0.07, 8, 104, 0.4, 315], // 172179 Cheese, cottage, creamed, large or small curd
  bagel: [0, 0, 0, 7.46, 0.2, 0.568, 0.344, 4.52, 0.07, 163, 0, 219, 3.57, 29, 107, 0.83, 422], // 174899 Bagels, plain, enriched, with calcium propionate (includes onion, poppy, sesame)
  tortilla: null,  // not looked up yet
  butter: [684, 0, 0, 2.32, 7, 0.005, 0.034, 0.042, 0.003, 3, 0.17, 24, 0.02, 2, 24, 0.09, 643], // 173410 Butter, salted
  strawberries: [1, 58.8, 0, 0.29, 2.2, 0.024, 0.022, 0.386, 0.047, 24, 0, 16, 0.41, 13, 153, 0.14, 1], // 167762 Strawberries, raw
  grapes: [3, 3.2, 0, 0.19, 14.6, 0.069, 0.07, 0.188, 0.086, 2, 0, 10, 0.36, 7, 191, 0.07, 2], // 174683 Grapes, red or green (European type, such as Thompson seedless), raw
};
