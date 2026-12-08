# MacroPlate

A mobile-friendly macro tracking web app. Sign in, and the home screen shows what you
ate today on a 3D plate. The meals you planned for today stay on it too, see-through, beside
what you ate (a meal planned for tomorrow or later is not on the plate until its own day),
and an empty plate means nothing is eaten or planned for today.

## The two pages

| Address | What it is |
| --- | --- |
| `/` | The **home page**: a tour of the app with live demos, for people who are not signed in yet. **Log in** and **Sign up** (top right, and in the page's buttons) open a pop-up that slides up on a phone and scales in on a larger screen. Esc, the ✕, a tap on the dimmed area, or the Back button closes it. `/#login` and `/#signup` open it directly. A third tab, **QR code** (`/#qr`), shows a code that opens the home page, so a phone can scan it from a computer's screen, with the address written out below it (for example `https://macroplate-qjdu.onrender.com/`). |
| `/app/` | **Your own page**: the plate, calendar, settings and the rest, described below. Signing in or up takes you here; the installed app starts here too. Visiting it signed out sends you to `/#login`, and visiting `/#login` while signed in sends you to `/app/`. |

The home page has no analytics and loads nothing from other sites. Its demos are the real thing, not
screenshots: you can type a meal in the box and the real voice-entry parser (`public/js/voice-parse.js`)
puts it on a real 3D plate (`public/js/plate.js`) while the calories and macros add up. Below it: every food
model (drawn once and scrolled past), the five screens as an animated tour, a demo of
**updating a food from its nutrition label** (sample labels are read by the app's real label reader,
`public/js/label-parse.js`, the numbers land in the same kind of check-and-edit form, doubtful ones are
marked and the live checks run on whatever you change; nothing is saved, and there is no camera on the page),
a phone whose theme, accent, background and plate you can change, a demo of **giving a food of your own a
look** (the app's real look picker, a ring of 3D models turned with the arrow keys or a swipe, picks one for a
sample food and it appears on a real 3D plate; nothing is saved), and an animation of what stays on your
device and what the server sees (only a hash of your email, a hash of your password, and a random account id).
The home page's fine print and footer say that all food numbers are estimates and where they come from. Everything honours
"reduce motion", and if WebGL is unavailable the plates are drawn flat instead.

- **Whatever you pick in "Make it yours" changes the whole page**, not just the phone: light or dark, accent color,
  background and plate style (including the hero's 3D plate), one at a time or with a quick look. The page keeps it
  for the tab; it never touches the look saved in the app. Until you pick something the phone cycles through the quick looks.
- **Animations start when you first look at them, and then never stop.** Everything is built while the page loads (one
  piece at a time, so nothing stalls), each demo begins from its first frame the first time its section is on screen,
  and from then on keeps playing whether or not it is in view, so scrolling back finds it where it would be, not
  restarting or jumping. The one thing skipped off-screen is drawing the 3D canvases (nobody can see that).
  Every section also has its full size from the first paint (placeholders where pictures or controls arrive later), so
  nothing on the page moves while the demos load or play (`test/pages.test.js` checks the markup for this).

## Getting around

Everything is one page. Home is in the middle and the other screens sit around it:

```
                 up: item macros
   left: settings      HOME      right: calendar
                 down: plate totals
```

| Key | Swipe (default: drag the page) | From home | Coming back |
| --- | --- | --- | --- |
| left arrow | swipe right | Settings: **quick looks** (Meadow, Midnight, Sunrise, Orchid, Blush: one tap sets theme, accent, plate and background together), theme, accent, plate and background on their own, spin, daily calorie limit, default serving sizes, swipe direction, week start | right arrow (swipe left) |
| right arrow | swipe left | Calendar: month by default; **+** zooms to a week, **−** zooms out to the year; ring per day vs. your calorie limit; faded days have no records; plan a meal across a span of days | left arrow (swipe right) |
| up arrow | swipe down | Item macros: the plate drops to the lower half and the camera turns and zooms to one food at a time. Right arrow (swipe left) shows the next food, left arrow (swipe right) the one before, and the plate turns the same way: the next food arrives from the right | down arrow (swipe up) |
| down arrow | swipe up | Totals: calories against your limit, protein/carbs/fat split, then two tabs: **On the plate** (per-food breakdown) and **Vitamins & minerals**. Left arrow shows the foods, right arrow shows the vitamins and minerals (swipe right / left in "Drag the page" mode); the content slides across and the card grows or shrinks smoothly, with the tabs staying put | up arrow (swipe down) |

- `Esc` goes home from any screen (inside a text box it first leaves the box). Arrow keys are ignored while you are typing in a field.
- On the plate itself a slow drag turns the plate; a quick flick changes screen.
- Swipes default to "Drag the page", like pulling the page along: swipe left to reach the Calendar, swipe up for the plate totals. Settings has a switch to "Match arrow keys" instead (swipe left = left arrow = Settings).
- A slide is never cut short: if you press another arrow while a screen is sliding, the move waits until the slide has landed and then runs, so fast key presses can't leave a screen stuck half-way.
- Calendar: up/down arrows move to the previous/next month, week or year; `T` jumps to today. Zoom with + and −, ctrl + scroll, a trackpad pinch, or a two-finger pinch on a phone. Double-click a day to zoom to its week.
- The browser's Back button returns home from any screen.
- Item macros and Plate totals always open at the top (calories and macros first), and each food on the Item macros screen starts at the top of its card, even if you had scrolled the vitamin list down before. The first food is shown every time you open Item macros.

## Planned meals on the plate, and confirming them

- **Planned foods never leave the plate until you eat them.** The plate is today's eaten foods (solid, first) plus every food of every meal planned for today (see-through), including a planned meal whose time has passed but that you have not confirmed. Add or eat something new and it lands on the plate *beside* the see-through foods; nothing see-through is removed. A meal planned for tomorrow or any later day is **not** on the plate today, not even see-through: it appears on its own day (the plate moves over at midnight). The plate holds the latest nine foods (the see-through ones are always counted last, so they are the ones kept), and the totals count everything on it.

- **See a plan on the plate.** In the Calendar, pick a day and tap a meal under **Planned**: the app goes back to the home screen and shows that meal on the plate, **see-through**, with "Planned meal" above it. **Back to today's plate** under the title returns to what you ate. Item macros and Plate totals describe the planned meal while it is shown.
- **Confirm each food as you eat it.** If the planned meal is for today, every food in it has its own **Confirm** button in the Plate totals list (and **Confirm eaten** on that food's Item macros screen), not one button for the whole plate. It asks for the **time eaten** (now, unless you change it; a time that has not happened yet is refused) and the **calories eaten** of that food. Leave the calories alone for all of it, or type fewer (or more) and that food, with its macros and vitamins, is scaled in proportion (the box shows the share and the protein, carbs and fat that go with it). A food with no calories (black coffee, water) is confirmed as it is.
- **Then just that food turns solid.** Confirming adds that one food to today's plate at that time and takes it out of the plan, in one step (both happen or neither does). It turns solid and counts in today's calories and ring; the rest of the meal stays on the plate, see-through, until you confirm each of its foods. When the last one is confirmed the plan is gone. The Totals list marks the eaten foods **Eaten** and keeps a hollow dot and a **Confirm** button on the ones still planned. Meals planned for other days can be looked at but not confirmed.
## On a phone

- **A double tap never zooms in** (`touch-action: manipulation`; pinching still works, which the calendar uses to zoom between week, month and year).
- **Pulling down never reloads the page.** `overscroll-behavior: none` on the app page, plus a small guard (`public/js/touch-lock.js`) for browsers that ignore it; it steps aside whenever a list or panel can be scrolled back up, so ordinary scrolling is untouched. Only the app page is locked: the home page scrolls and refreshes like any website.
- **Hiding the browser's address bar.** A web page cannot hide it by itself, but there are two ways. An app added to the home screen ("Add to Home Screen" or "Install") opens with no address bar at all. On phones whose browser allows it (Android), **Settings > Navigation > Full screen** hides it while you use MacroPlate; it takes effect on your first tap each visit, and is remembered on that device only. iPhone Safari has no such option, so Settings shows the Add to Home Screen tip there instead.

## Serving sizes

Amounts are counted the way people measure them, not in grams: **How many** next to **Portion**.

- Everyday foods use their natural unit: chicken, steak, salmon and tuna in **oz**; rice, oats, pasta and berries in **cups**; pizza, bread and bacon in **slices**; eggs, bananas and oranges by the piece; cola by the **can**; peanut butter in **tbsp**; coffee, milk and juice in **cups** (or **fl oz**). Grams are always the last choice in the list.
- Things you count move in **whole numbers** (1 slice, 2 slices, never 1.1), cups in quarters (¼ cup), spoons and ounces in halves. Restaurant items start at their own serving ("1 sandwich", "1 slice") and count the same way, with ounces (or fluid ounces and cups for drinks) and grams as other choices.
- Changing the portion keeps the amount: 1 cup of coffee becomes 8 fl oz. A serving that does not round neatly stays in grams.
- **The plate shows the amount, not just the food.** Each of the 44 everyday foods has its own 3D model, and it is drawn in the same measure you pick: 1 tbsp of butter is one tablespoon-sized slab cut off a stick (1/8 of it), 8 tbsp is the whole stick, more is more sticks; 2 eggs are two eggs, 3 slices of bacon are three strips, 1 cup of rice fills a bowl to the right level, a glass of milk is filled to the right line, 8 oz of chicken is a bigger breast than 3 oz, and half a banana, apple or carrot is drawn as half. A food the app has no model for (a custom food, a restaurant item) is drawn with a model for its kind of food, as before.
- Each food is still stored in grams (that is what the calories are worked out from); the entry also keeps a short `portion` label such as "2 slices", so screens can say "2 slices (214 g)". Older entries without one show just the grams.
- **Settings > Default serving sizes** uses the same units (for example chicken in oz, rice in cups). The unit tables are in `public/js/portions.js` and `public/js/foods.js`.

## Voice entry and restaurant lookup

**Voice (the microphone button on the home screen).** Say or type a sentence, then check it on a
review screen before anything is saved:

- *"I had two eggs and toast for breakfast"* logs what you ate (at breakfast time if that has passed, otherwise now).
- *"Plan chicken and rice for dinner tomorrow at 6:30 pm"* plans a meal.
- *"Lunch every weekday: a turkey sandwich"* or *"breakfast every day for 10 days, oatmeal"* plans a repeating span.
- It understands amounts (*200 grams of chicken*, *a cup of rice*, *two slices of pizza*, *half an avocado*), days (*tomorrow*, *on Friday*, *yesterday*), clock times (*at 7*, *at noon*), and restaurants (*a Big Mac from McDonald's*).
- Everything can be changed on the review screen: the amounts, the match ("Change"), the time, eaten vs. planned, and the repeat days.

Speech is turned into text by the browser's own speech service (Chrome, Edge and Safari have one; Firefox does not, and neither
do some installed home-screen apps). MacroPlate receives only the text; **no audio is recorded or stored**. Where speech is
unavailable you can type, or use your phone keyboard's microphone key.

**iPhone, iPad and Mac.** The voice screen recommends the device's own **keyboard dictation** first, in a closable card:
opening the screen puts the cursor in the text box (so the iPhone keyboard comes up) instead of starting the page's microphone, and
the card says how to use it (iPhone/iPad: the keyboard's microphone; Mac: the microphone key or Fn twice) and where to turn Dictation
on. Closing the card is remembered on that device, and a "Show dictation tips" link brings it back. The page's own microphone button is still there as the backup.
It is shown for any browser on those devices (`public/js/dictation.js`, tested in `test/dictation.test.js`).

**Safari (Mac, iPhone, iPad).** Safari uses Apple's speech engine, so the page's microphone button works a little differently there:

- It listens for **one sentence at a time**; tap the microphone again to add more (Chrome keeps listening).
- It needs **Dictation (and Siri) turned on** in the device settings (Mac: System Settings > Keyboard > Dictation; iPhone/iPad:
  Settings > General > Keyboard > Enable Dictation), permission for the site to use the **microphone** (Safari Settings > Websites),
  and, on iPhone/iPad, **Speech Recognition** allowed for Safari (Settings > Privacy & Security). It also needs a secure (https) page.
- It is not available in an app saved to the home screen, or before Safari 14.1 / iOS 14.5. Typing, or the keyboard's own microphone
  key, always works.
- If something is missing, the voice screen says which of these it is (an unexpected failure shows its error code). The logic is in
  `public/js/speech.js` and is tested without a browser in `test/speech.test.js`; it has not been tried on real Apple devices from this project's development machine, so if it still fails for you, the message on the voice screen tells us where.

**Restaurants (Add > Restaurants).** Search menu items and add them to what you ate or to a planned meal, choosing the serving size.
Data comes from [USDA FoodData Central](https://fdc.nal.usda.gov/) (free, public domain), through the server so the key stays private.
Its restaurant entries cover long-established chains (for example McDonald's, Subway, Taco Bell) and are older (around 2018),
so values can differ from today's menus. Newer chains such as Chick-fil-A, Chipotle and Starbucks are only in USDA as packaged
products, not menu items. For exact numbers use the restaurant's own nutrition page and enter them with "Custom food".

**How restaurant items look on the plate.** Each item is drawn with a 3D model chosen from its name: a Big Mac or Whopper as a
burger, a sub or hot dog as a sandwich, a burrito or taco as a wrap, a pizza slice, a bowl of soup (broth colored by the name, so
tomato soup is red and Zuppa Toscana is creamy), and a cup for drinks (a paper cup for coffee and tea, a clear cup with a straw for
sodas, juices and shakes). Anything unrecognised gets a plain mound, and you can pick the look yourself under **Add > Custom food > Looks like**.
The matching rules are in `public/js/food-category.js` and the kind-of-food models in `public/js/food-models.js`; the everyday foods' own models are described under Serving sizes.

**Giving a custom food a look.** Under **Add > Custom food**, **Looks like** opens a pop-up with one of the app's 51 3D models in front of you: a plain mound
(what a custom food was always drawn as), the 44 everyday foods (a banana, a stick of butter, a glass of milk...) and six dishes (burger, sub, hot dog, wrap, soup, noodle soup),
in a ring that loops (the last model is just left of the first). It is a horizontal, circular choice: on a phone, **swipe or drag** and the ring follows your finger, so dragging right
brings the model on the left to the front and dragging left brings the one on the right; one ordinary swipe moves one model. On a computer, the **left arrow** shows the model on the left and the **right arrow**
the one on the right (Home and End jump to the ends), and tapping or clicking a model beside the front one brings it forward. Chips under the ring (Meat & fish, Grains & bread, Fruit & veg...) jump to a group.
**Use this look** saves the choice as the food's `category`, `variant` and `color`, the same three fields the rest of the app already draws foods from, so the look follows the
food onto the plate, into plans and history, and into backups and device transfers, with nothing new to store. An everyday food's look is drawn from its amount, like the foods it came from, and the
servings list switches to fluid ounces and cups for a drink. The ring is a single 3D scene that is built only when the pop-up opens (a few models at a time), and a device that cannot draw 3D shows the look's color in place of the model, with the same swipe, arrow keys, buttons, names and groups.

**Your foods: custom foods are kept on the device.** A food added with **Custom food…** (its name, look, amount, calories, macros and any vitamins and minerals) is saved in the account's on-device
records the moment it is added to the plate, to a planned meal or to a voice-entry list, so it never has to be typed twice. It is stored per 100 g (the totals you typed are divided by the amount you
ate, kept to a thousandth, so the same amount comes back as exactly the numbers you typed) with its look and the amount you typed as its usual serving. The next time the food chooser opens, the foods
you kept are chips under **Your foods**, above the everyday foods (the search box finds them too); picking one fills in your usual amount, and any other amount is worked out from the per-100 g numbers, vitamins
and minerals included. Typing a custom food again under the same name updates the one you have, not a second copy (vitamins you do not type again are kept), and numbers that cannot be real for the amount
(more than 1000 kcal in 100 g, or more protein, carbs and fat than the amount itself) are not saved: the food is still added, and the message says why it was not kept. Up to 200 foods are kept.

**Settings > Your foods** lists them, A to Z, each with its look, usual amount, calories and how many vitamins and minerals it has. **Label photo** is the same on-device reader as **Nutrition labels** (the first-use warning,
the photo, every number shown beside the photo to check and fix, nothing saved until you press Save), but the numbers, vitamins and minerals it reads go into the food itself and the food is marked "numbers from a label". **Edit**
opens the same form with the food's numbers filled in, for its name, look and usual amount (change the amount and the numbers follow it, until you change a number by hand), and **Delete** removes it (meals you already logged keep it).
Saved foods are on the device only: they are in encrypted backups and device transfers (merged without overwriting this device's own copy of a food, and never adding a name twice) and are erased with the rest of the account's data.
The rules are in `public/js/data/custom-foods.js` (plain code, tested) and the list the screens read is `public/js/my-foods.js`.

## Vitamins and minerals

Next to protein, carbs and fat, foods can carry 11 vitamins (A, C, D, E, K, B1, B2, B3, B6, folate, B12) and 6 minerals (calcium,
iron, magnesium, potassium, zinc, sodium).

- **Item macros (up arrow from home):** open "Vitamins & minerals" under the macros to see that one food's amounts and the percent of the FDA Daily Value.
- **Plate totals:** the "Vitamins & minerals" tab adds up everything on the plate (or in the planned meal) against the Daily Value; sodium is a limit and turns red above 100%.
- **Where the numbers come from:** the built-in foods carry typical values from USDA FoodData Central (`public/js/preset-micros.js`, with the USDA entry named on every row); restaurant and "everyday food" search results bring whatever the USDA entry lists; for **Custom food** you can type the values from a nutrition label (optional).
- **Unknown is not zero.** If a food does not list a nutrient, it is left out rather than counted as 0. Totals show a `*` when some foods on the plate did not list that nutrient, so the real amount may be higher. Nutrients no food lists are not shown at all.
- Daily Values are the adult FDA values (`public/js/nutrients.js`); they are a general reference, not personal medical advice. Packaged (Branded) USDA entries often list only the nutrients printed on the label, and a few built-in foods (corn flakes, hummus, flour tortilla) have no vitamin data yet; a photo of the food's nutrition label (next section) fills in whatever its label lists.
- Vitamins are stored on your device with the rest of each meal, and older backups and foods without them keep working.

**All food numbers are estimates.** They are typical values, not measurements of your exact portion, and they are not medical advice. The app says
so, and where each kind comes from, in **Settings > About the numbers** (wording in `public/js/disclosure.js`), in short on the plate totals and the
restaurant search, and on the home page (fine print and footer). The sources: built-in foods are typical USDA FoodData Central values; restaurant and packaged-food
search results are fetched by the server from the FoodData Central API with the server's own key (`FDC_API_KEY`, never sent to the browser); a food updated from a
label uses the numbers printed on the package, as read from the photo and checked by you; a custom food uses what you typed.

Set a free key from <https://fdc.nal.usda.gov/api-key-signup> as `FDC_API_KEY` (in Render's Environment tab, or your shell for local use).
Without one the shared `DEMO_KEY` is used, which is limited to a handful of requests per hour for everyone and is usually exhausted.

## Updating a food from its nutrition label

**Settings > Nutrition labels > Update a food from its label** replaces a food's numbers with the ones printed on its package. It works for any
everyday food (also the ones that already show vitamins) and for restaurant and packaged foods found with the search.

1. **Pick the food.** Search the everyday foods, or press "Search restaurants & packaged foods" to look one up.
2. **Give a picture of the label.** On a phone, "Take a photo" opens the camera (the file input's `capture` hint); "Choose from files" picks a saved photo.
   A computer has no camera route: it opens the file picker.
3. **Check and fix.** The label's serving size, calories, protein, carbs, fat and any vitamins and minerals it lists are typed into a form next to the picture.
   Numbers the reader was unsure of are outlined, and numbers that cannot be right (a macro heavier than the serving, calories that do not match the macros,
   an absurd vitamin amount) are listed in plain words. Nothing is saved until you press **Save these numbers** (once more if warnings are showing).
   "Type the numbers instead" skips the reader.
4. **A warning on first use.** The first time, a pop-up says reading a label from a photo can make mistakes and asks you to confirm
   ("I understand, continue") before the camera or file picker is offered. The confirmation is remembered on the device, per account.

What changes: the food's calories, protein, carbs and fat per 100 g (the label's per-serving numbers are scaled by the serving size) and any vitamins and minerals the label lists.
Vitamins the label does not list keep what the app already knew. Foods updated this way are marked "Numbers from a nutrition label you scanned" in the food picker, appear
under **Settings > Nutrition labels** with a **Restore** button (back to the app's own numbers), and travel with your backups and device transfers.
Meals you already logged keep the numbers they had; new meals use the label's numbers. The foods you added yourself have their own button for this under **Settings > Your foods** (described under Serving sizes), and are also listed first in this pop-up's food list.

How it reads: the picture is turned to grayscale and read **on the device** with [tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0; its English data comes from
`@tesseract.js-data/eng`). The photo is never uploaded. The reader is loaded only when you scan a label; the first scan downloads its core (about 4 MB) and English data
(about 3 MB) from this site, and the browser keeps them. `server/app.js` serves them from `node_modules` at `/vendor/tesseract/...`, and only those files get a Content-Security-Policy
that adds `'wasm-unsafe-eval'` (WebAssembly needs it); every page keeps the strict policy. The reading rules are plain code in `public/js/label-parse.js` (tested on noisy
sample text); a hard photo is read up to three times at different sizes and the readings are combined. It is good, not perfect, which is why you always confirm.
## Where your data lives, and moving it between devices

**Your meals, plans, settings and display name are stored only on the device you are using**, in the
browser's own database (IndexedDB), one per account. The online database holds just your email
and password (both encrypted), a random account id and sign-in sessions. So a phone
and a laptop share the same login but each keeps its own data, and nothing about what you eat is ever
sent to the server (the only requests are sign-in and the restaurant lookup, which sends the search words).

To use the same data on a second device, move it yourself:

1. On the device that has your data: **Settings > Your data > Send to another device**. Choose a passphrase
   (8+ characters) and create the backup file. It is encrypted, so it is safe to e-mail to
   yourself or keep in a cloud drive.
2. Move the file across: the phone's Share button (AirDrop, Nearby Share, messages, mail), a USB stick, or any drive.
3. On the other device sign in with the same email and password, then **Settings > Your data > Receive from another device**.
   Pick the file, enter the passphrase, and choose **Add to what is here** (safe, can be repeated: nothing is added twice)
   or **Replace what is here**.

Things to know:

- **There is no online copy.** Clearing the browser's site data, uninstalling the home-screen app, or losing the device
  loses the data. The app reminds you to back up after 30 days, and **Settings > Your data** has a button to ask the browser
  to keep the data. On iPhone, Safari may clear a site's storage after about 7 days of not opening it; adding MacroPlate to the
  Home Screen and making a backup now and then avoids that.
- The data on the device itself is not encrypted (like any website's local storage); only the backup file is.
- Adding from a backup never deletes anything, so an entry deleted on one device comes back if the other device still has it.
- Backups need a secure page: https:// (as on Render) or `localhost`.
- Data saved on the server by an earlier version is moved onto the device the first time you sign in, then deleted from the server.

## Run it

Needs Node 22.13+ (built-in SQLite). Dependencies: Express, bcryptjs, pg, Three.js, tesseract.js (reads nutrition labels on the device).

```powershell
npm install
npm run dev          # http://localhost:3000  (restarts on server changes)
npm run start:lan    # also reachable from your phone on the same Wi-Fi (prints the URL)
npm test             # server tests on SQLite and a real Postgres engine (PGlite, also over the network), on-device storage and backup tests, and checks of both pages and the home page demos
```

On a phone, open the printed address and use "Add to Home Screen" to install it like an app.

## Put it online

GitHub only stores the code; the app needs a server and a database, so it must run on a host.
`render.yaml` is a ready-made config for [Render](https://render.com):

1. Sign in to Render with GitHub, then **New > Blueprint** and pick this repository.
2. Apply the blueprint. After the build finishes, Render shows the public `https://….onrender.com` link.
3. Open it on a phone and use "Add to Home Screen".

### Keep accounts across restarts: a free hosted database (Neon)

Render's free web service has a temporary disk and sleeps after ~15 minutes idle, so on its own
the accounts (email hash, password hash) reset on every restart or deploy; meals are unaffected
because they live on your devices. Point the app at a free hosted Postgres database and the
accounts persist too. The database stays tiny: it never holds meals, plans or settings.

1. Create a free project at [neon.com](https://neon.com) (sign in with GitHub, no card needed).
   Pick the region closest to your Render service.
2. On the project's dashboard click **Connect** and copy the connection string
   (`postgresql://…neon.tech/…?sslmode=require`). Treat it like a password.
3. In Render open the `macroplate` service > **Environment**, add `DATABASE_URL` with that string,
   and save. Render redeploys; the tables are created automatically on first start.

The database is chosen at start-up: `DATABASE_URL` set means hosted Postgres, otherwise a local
SQLite file (`data/macroplate.db`) on your own machine. `EMAIL_PEPPER` must be set whenever
`DATABASE_URL` is, and must never change, or returning users could not sign in.
The first deploy with a new database starts empty; data from the old temporary disk is not copied.

Any host that runs Node 22.13+ works: run `npm ci` then `npm start`, set `HOST=0.0.0.0`,
`COOKIE_SECURE=1`, `TRUST_PROXY=true`, a long random `EMAIL_PEPPER`, and `DATABASE_URL`.

## How it is built

| Part | Where |
| --- | --- |
| Server, security headers, static files | `server/app.js` |
| Sign up / sign in / sign out / sessions | `server/routes/auth.js` |
| Hashing helpers, rate limiter | `server/security.js` |
| Database layer (accounts and sessions only; SQLite or Postgres) | `server/db.js` |
| One-time move of older server-side data onto the device | `server/routes/legacy.js` |
| On-device data: IndexedDB store, food/meal rules, plate and calendar totals, settings; eating one food of a planned meal (`takeMealItem`, tested; `completeMeal` adds the food and trims the plan in one step) | `public/js/data/store.js`, `records.js`, `local.js`, `settings.js` |
| "Confirm eaten" pop-up (time and calories) behind a food's Confirm button (Totals list, Item macros) | `public/js/eat-view.js` |
| Phone behaviour: no double-tap zoom, no pull-down reload, optional full screen | `public/js/touch-lock.js`, `public/css/styles.css` |
| Encrypted backup file (create, read, validate, merge) | `public/js/data/backup.js` |
| Send / Receive dialog for moving data between devices | `public/js/transfer-view.js` |
| App page (`/app/`) markup and styles | `public/app/index.html`, `public/css/styles.css` |
| Boot (sends signed-out visitors to `/#login`), the plate's home screen | `public/js/app.js` |
| Home page (`/`) markup and styles | `public/index.html`, `public/css/site.css` |
| Home page: boot, scroll reveal, signed-in state | `public/js/landing.js` |
| Log in / Sign up / QR code pop-up (animation, Back button, `/#login`, forms) | `public/js/landing/auth-dialog.js` |
| QR code maker (byte mode, error correction M, versions 1-10; drawn on the device, no outside service; tested against the standard's worked example and a decoder) | `public/js/landing/qr-code.js`, `test/qr-code.test.js` |
| Home page demos: self-playing meal and typing, tour, look customiser, food gallery, flat plate drawing | `public/js/landing/hero-demo.js`, `demo-meals.js` (pure, tested), `typewriter.js`, `tour.js`, `look-demo.js`, `food-gallery.js`, `flat-plate.js` |
| Home page: nutrition-label demo (sample labels through the real label reader, editable; the labels are pure and tested) | `public/js/landing/label-demo.js`, `label-demo-data.js`, `test/label-demo-data.test.js` |
| Home page: look-picker demo (a sample food is typed, the real picker is turned with arrow keys and group chips, and the look lands on a 3D plate; the sample foods and the route are pure and tested) | `public/js/landing/model-demo.js`, `model-demo-data.js`, `test/model-demo-data.test.js` |
| The look picker for custom foods: the 51 looks and their groups (pure, tested), the ring's arithmetic (pure, tested), the carousel (swipe, arrow keys, chips, caption), its single 3D scene, and the pop-up | `public/js/model-choices.js`, `carousel-math.js`, `model-carousel.js`, `model-ring-3d.js`, `model-dialog.js`, `test/model-choices.test.js`, `test/carousel-math.test.js` |
| What the app says about its numbers being estimates and where they come from (Settings card, plate totals, restaurant search) | `public/js/disclosure.js` |
| Home page: wait for the first look, then keep running (`firstView`, `[data-start-on-view]`); the look picked for the whole page | `public/js/landing/first-view.js`, `page-look.js`, `public/css/site.css` |
| Quick looks (the five presets) used by Settings and the home page | `public/js/look-presets.js` (pure, tested) |
| Remembers your theme and colours so the home page and the app match | `public/js/appearance.js` |
| Moving between screens: arrow keys, swipes, slide transitions, Back button | `public/js/nav.js` |
| Item macros and plate totals screens (and which meal the plate shows: `plateView()` in `public/js/state.js`) | `public/js/plate-views.js` |
| Settings screen | `public/js/settings-view.js`, `public/js/appearance.js` |
| Calendar screen (month / week / year, rings) | `public/js/calendar-view.js`, `public/js/ring.js` |
| Add food / plan meal sheet (default servings, repeat over days) | `public/js/sheet.js` |
| Food chooser: everyday foods and restaurant menu search | `public/js/picker.js`, `public/js/chains.js` |
| Serving units (oz, cups, slices...), whole-number steps, the "How many / Portion" control | `public/js/portions.js` (pure, tested), `public/js/amount.js` |
| Voice: phrase parser (pure, tested), browser speech wrapper, dialog and review screen | `public/js/voice-parse.js`, `public/js/speech.js`, `public/js/voice-view.js` |
| Food/restaurant lookup (USDA client, cache, rate limit) | `server/lookup.js`, `server/routes/lookup.js` |
| 3D scene: plate, camera moves, focus on one food | `public/js/plate.js` |
| Where each food sits on the plate (food 1 at the back, the rest counter-clockwise, so "next" is to the right) | `public/js/plate-layout.js` (tested) |
| Procedural 3D food models by kind of food, and the code that sizes an everyday food's model to its amount | `public/js/food-models.js` |
| The 44 everyday foods' own models (butter on its stick, eggs, bacon, bananas...) | `public/js/food-presets.js` (tested) |
| Bowls, glasses and mugs for the foods served in one (rice, oats, salad, milk, coffee...) | `public/js/food-vessels.js` |
| Shared model tools: random numbers, materials, shapes, heaps, amount helpers | `public/js/food-kit.js` |
| Food catalogue (nutrition per 100 g, which 3D model each food uses) | `public/js/foods.js` |
| Vitamins and minerals: nutrient list, Daily Values, totals; the built-in foods' values | `public/js/nutrients.js`, `public/js/preset-micros.js` |
| Nutrition label scan: reading rules (pure, tested), photo preparation and the on-device reader, the pick / photo / check-and-fix dialog and first-use warning | `public/js/label-parse.js`, `public/js/label-scan.js`, `public/js/label-view.js` |
| Your foods (custom foods kept on the device): the rules, saving a typed food, editing, the list the screens read, and where they appear in Settings and the label pop-up | `public/js/data/custom-foods.js`, `public/js/my-foods.js`, `public/js/data/local.js`, `public/js/picker.js` (`remember`), `public/js/settings-view.js`, `public/js/label-view.js`, `test/data-custom-foods.test.js`, `test/my-foods.test.js` |
| Numbers copied from labels: checks, storage per account, backups, applying them to the everyday foods | `public/js/data/labels.js`, `public/js/data/local.js`, `public/js/foods.js` (`useLabels`), `test/data-labels.test.js` |
| The text reader's files (served from `node_modules` with a WebAssembly-only policy exception) | `/vendor/tesseract` in `server/app.js` |

## Privacy and security

- **Password:** bcrypt (cost 12, random salt per password). Never stored or logged in plain text.
- **Email:** stored only as an HMAC-SHA256 hash, keyed with a secret that lives in
  `data/secrets.json` (outside the database). The address itself is never saved, so the
  app cannot e-mail you. Back up `data/secrets.json` together with the database: without
  it nobody can sign in. Set the `EMAIL_PEPPER` environment variable to supply your own.
- **Sessions:** random 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie (add `Secure`
  by running behind HTTPS with `COOKIE_SECURE=1`). The database stores only a SHA-256 of it.
- **Personal data stays on the device:** the server has no tables or routes for meals, plans or settings
  (`npm test` checks that those routes do not exist). It sees an account id (a random UUID), not what you eat.
- **Label photos:** read on the device by a text reader served from this site; the picture is never sent anywhere. Only `/vendor/tesseract` files may compile WebAssembly (`'wasm-unsafe-eval'`); no page or other script gets that.
- **Backup files:** AES-256-GCM with a PBKDF2-SHA256 key (600,000 rounds, random salt and IV, header authenticated).
  Imported files are validated entry by entry and size-limited before anything is saved.
- **Abuse limits:** login attempts are limited per account and per IP; sign-ups per IP.
- **Browser:** strict Content-Security-Policy, same-origin + JSON-only writes (CSRF), and
  user text is only ever inserted as text, never as HTML. No inline scripts or styles: the only inline
  code is each page's `importmap`, allowed by its hash (`importMapHashes()` in `server/app.js` reads every
  page, so a new page needs no manual list). `test/pages.test.js` checks this for both pages.

`data/` (database and secrets) and `node_modules/` are git-ignored.

## Notes

- Nutrition numbers in `foods.js` are estimates: typical values per 100 g (see "All food numbers are estimates" above).
- The plate shows up to 9 foods at a time (the latest ones); totals count everything.
