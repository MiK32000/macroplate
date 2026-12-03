// Popular restaurant chains: the names people say or type, so a phrase like
// "a Big Mac from McDonald's" can be split into the food and the place.
// Plain ES module with no browser APIs, so the server and the tests can import it too.

export const CHAINS = [
  { id: 'mcdonalds', name: "McDonald's", aliases: ["mcdonald's", 'mcdonalds', 'mcdonald', 'mc donalds', "mickey d's"] },
  { id: 'burgerking', name: 'Burger King', aliases: ['burger king'] },
  { id: 'wendys', name: "Wendy's", aliases: ["wendy's", 'wendys'] },
  { id: 'kfc', name: 'KFC', aliases: ['kfc', 'kentucky fried chicken'] },
  { id: 'tacobell', name: 'Taco Bell', aliases: ['taco bell'] },
  { id: 'subway', name: 'Subway', aliases: ['subway'] },
  { id: 'pizzahut', name: 'Pizza Hut', aliases: ['pizza hut'] },
  { id: 'dominos', name: "Domino's", aliases: ["domino's", 'dominos'] },
  { id: 'dunkin', name: "Dunkin'", aliases: ["dunkin' donuts", 'dunkin donuts', "dunkin'", 'dunkin'] },
  { id: 'arbys', name: "Arby's", aliases: ["arby's", 'arbys'] },
  { id: 'popeyes', name: 'Popeyes', aliases: ['popeyes', "popeye's"] },
  { id: 'chickfila', name: 'Chick-fil-A', aliases: ['chick-fil-a', 'chick fil a', 'chickfila'] },
  { id: 'chipotle', name: 'Chipotle', aliases: ['chipotle'] },
  { id: 'starbucks', name: 'Starbucks', aliases: ['starbucks'] },
  { id: 'panera', name: 'Panera Bread', aliases: ['panera bread', 'panera'] },
  { id: 'fiveguys', name: 'Five Guys', aliases: ['five guys'] },
  { id: 'pandaexpress', name: 'Panda Express', aliases: ['panda express'] },
  { id: 'innout', name: 'In-N-Out', aliases: ['in-n-out', 'in n out'] },
  { id: 'sonic', name: 'Sonic', aliases: ['sonic drive-in', 'sonic'] },
  { id: 'jackinthebox', name: 'Jack in the Box', aliases: ['jack in the box'] },
  { id: 'carlsjr', name: "Carl's Jr.", aliases: ["carl's jr", 'carls jr', "hardee's", 'hardees'] },
  { id: 'whataburger', name: 'Whataburger', aliases: ['whataburger'] },
  { id: 'papajohns', name: "Papa John's", aliases: ["papa john's", 'papa johns'] },
  { id: 'littlecaesars', name: "Little Caesars", aliases: ["little caesar's", 'little caesars'] },
  { id: 'dairyqueen', name: 'Dairy Queen', aliases: ['dairy queen'] },
  { id: 'olivegarden', name: 'Olive Garden', aliases: ['olive garden'] },
  { id: 'applebees', name: "Applebee's", aliases: ["applebee's", 'applebees'] },
  { id: 'chilis', name: "Chili's", aliases: ["chili's", 'chilis'] },
  { id: 'outback', name: 'Outback Steakhouse', aliases: ['outback steakhouse', 'outback'] },
  { id: 'ihop', name: 'IHOP', aliases: ['ihop'] },
  { id: 'dennys', name: "Denny's", aliases: ["denny's", 'dennys'] },
  { id: 'shakeshack', name: 'Shake Shack', aliases: ['shake shack'] },
  { id: 'wingstop', name: 'Wingstop', aliases: ['wingstop'] },
  { id: 'jerseymikes', name: "Jersey Mike's", aliases: ["jersey mike's", 'jersey mikes'] },
  { id: 'jimmyjohns', name: "Jimmy John's", aliases: ["jimmy john's", 'jimmy johns'] },
  { id: 'qdoba', name: 'Qdoba', aliases: ['qdoba'] },
  { id: 'timhortons', name: 'Tim Hortons', aliases: ['tim hortons'] },
];

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Longest alias first so "dunkin' donuts" wins over "dunkin'".
const MATCHERS = CHAINS
  .flatMap((chain) => chain.aliases.map((alias) => ({ chain, alias })))
  .sort((a, b) => b.alias.length - a.alias.length)
  .map(({ chain, alias }) => ({ chain, re: new RegExp(`(^|[^a-z0-9])(${escapeRegExp(alias)})(?![a-z0-9])`, 'i') }));

/** Curly apostrophes and case are ignored when matching. */
export const normalizeChainText = (text) => String(text).replace(/[‘’]/g, "'").toLowerCase();

/**
 * Finds the first chain mentioned in `text`.
 * Returns { chain, index, length } (index/length locate the alias in `text`) or null.
 */
export function findChain(text) {
  const s = normalizeChainText(text);
  let best = null;
  for (const { chain, re } of MATCHERS) {
    const m = re.exec(s);
    if (!m) continue;
    const index = m.index + m[1].length;
    if (!best || index < best.index) best = { chain, index, length: m[2].length };
  }
  return best;
}

export const chainByName = (name) => (name ? findChain(name)?.chain ?? null : null);
