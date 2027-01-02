// Names reduced to their word stems, to see that two are the same word: Foot and Feet, Car and Cars, Fly and
// Flying. Some such pairs are still different things, such as Glass and Glasses, so a match is a reason to
// look and never proof. Pure: no I/O.
const IRREGULAR = {
  feet: "foot",
  teeth: "tooth",
  geese: "goose",
  mice: "mouse",
  lice: "louse",
  children: "child",
  people: "person",
  men: "man",
  women: "woman",
  oxen: "ox",
  dice: "die",
  leaves: "leaf",
  knives: "knife",
  wolves: "wolf",
  lives: "life",
  flew: "fly",
  flown: "fly",
  frozen: "freeze",
  froze: "freeze",
  broken: "break",
  broke: "break",
  burnt: "burn",
  ran: "run",
  swam: "swim",
};
const ENDINGS = ["ing", "ed", "es", "s"];
const FILLERS = new Set(["a", "an", "the", "of", "and"]);

function stemWord(word) {
  let stem = Object.hasOwn(IRREGULAR, word) ? IRREGULAR[word] : word;
  stem = stem.replace(/(?<=..)ies$|(?<=..)ied$/, "y");
  for (const ending of ENDINGS) {
    const rest = stem.slice(0, -ending.length);
    const isEnding =
      stem.endsWith(ending) &&
      rest.length >= 3 &&
      /[aeiouy]/.test(rest) &&
      !(ending === "s" && /[su]$/.test(rest)) && // glass, cactus
      !(ending === "es" && !/(s|x|z|ch|sh)$/.test(rest)); // boxes, but not capes: that is cape + s
    if (!isEnding) continue;
    stem = rest;
    if (ending === "ing" || ending === "ed") stem = stem.replace(/([^aeiouls])\1$/, "$1"); // running
    break;
  }
  return stem.replace(/(?<=...)e$/, ""); // race and racing
}

const wordsOf = (name) =>
  name
    .toLowerCase()
    .replace(/'s?\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !FILLERS.has(word));

// The stems of a name, in an order that does not depend on how it was written.
export const stemsOf = (name) => wordsOf(name).map(stemWord).sort();

// True for the same words in another form or order, also when they are written as one: Fire Truck and Firetrucks.
export const isSameStem = (a, b) => {
  const joined = (name) => stemWord(wordsOf(name).join(""));
  return stemsOf(a).join(" ") === stemsOf(b).join(" ") || joined(a) === joined(b);
};

// How two names differ by one letter: "spelling" when it was left out or swapped with its neighbour, as in Color
// and Colour, or "letter" when it is another one, as in House and Horse. Null when they differ by more.
export function findTypo(a, b) {
  const [x, y] = [a, b].map((name) => wordsOf(name).join("")).sort((p, q) => p.length - q.length);
  if (x.length < 5 || y.length - x.length > 1 || x === y) return null;
  let i = 0;
  while (x[i] === y[i]) i++;
  if (x.slice(i) === y.slice(i + 1)) return "spelling";
  if (x[i] === y[i + 1] && x[i + 1] === y[i] && x.slice(i + 2) === y.slice(i + 2))
    return "spelling";
  return x.slice(i + 1) === y.slice(i + 1) ? "letter" : null;
}

const MOST = 10; // matches in a list at once

// The best matches for a text: [item], and how many more there are. Its own name counts before its other names.
export function findMatches(items, text) {
  const query = text.trim().toLowerCase();
  if (!query) return { matches: [], more: 0 };
  const score = ({ name, aliases = [] }) => {
    const own = name.toLowerCase();
    if (own === query) return 0;
    if (own.startsWith(query)) return 1;
    if (own.split(/[ -]/).some((word) => word.startsWith(query))) return 2;
    if (aliases.some((alias) => alias.toLowerCase().startsWith(query))) return 3;
    return own.includes(query) ? 4 : 5;
  };
  const found = items
    .map((item) => ({ item, rank: score(item) }))
    .filter(({ rank }) => rank < 5)
    .sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name));
  return {
    matches: found.slice(0, MOST).map(({ item }) => item),
    more: Math.max(0, found.length - MOST),
  };
}
