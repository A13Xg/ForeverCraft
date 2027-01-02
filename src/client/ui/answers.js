// The Answers window in the admin menu: what the AI judge said about each pair, newest first, with every idea
// it had (ADR 0014). It only reads the log.
import { make } from "./tile.js";

const MOST = 200; // rows shown at once. Searching still looks through all of them
const isGood = ({ fit }) => fit === "strong" || fit === "fair";
const droppedIdea = ({ output, ideas }) =>
  output === null && ideas.some((idea) => isGood(idea) && idea.name.toLowerCase() !== "nothing");
const FILTERS = {
  all: () => true,
  made: ({ output }) => output !== null,
  nothing: ({ output }) => output === null,
  dropped: droppedIdea,
};
const KINDS = { new: "New element", existing: "New recipe", nothing: "Can't combine" };

const load = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`could not load ${path}: ${res.status}`);
  return res.text();
};

export function mountAnswers() {
  const $ = (id) => document.getElementById(id);
  const list = $("answers-list");
  const filter = $("answers-filter");
  const search = $("answers-search");
  let entries = [];
  let items = new Map();

  // An element can be gone by now, because it was denied. Then its id has to do.
  const label = (id) => {
    const item = items.get(id);
    return item ? `${item.emoji} ${item.name}` : id;
  };
  const pairName = ({ inputs }) => inputs.map(label).join(" + ");

  function createIdeas({ ideas, output }) {
    const table = make("table", "ideas");
    const head = make("tr");
    for (const title of ["Idea", "Fit", "Why"]) {
      const cell = make("th", "", title);
      cell.scope = "col";
      head.append(cell);
    }
    table.append(head);
    for (const { name, listed, fit, link } of ideas) {
      const row = make("tr");
      const idea = make("td", "", listed ? label(listed) : name);
      const isPicked =
        output !== null && (listed ?? name.toLowerCase().replace(/ /g, "-")) === output;
      const note = isPicked ? "picked" : listed ? "in the game" : "";
      if (note) idea.append(make("span", "review-kind", note));
      row.append(idea, make("td", `fit-${fit}`, fit), make("td", "", link));
      table.append(row);
    }
    return table;
  }

  function createRow(entry) {
    const row = make("details", "fold answer");
    const summary = make("summary");
    const result = entry.output === null ? "nothing" : label(entry.output);
    summary.append(make("span", "answer-pair", `${pairName(entry)} = ${result}`));
    const time = new Date(entry.at).toLocaleString([], { dateStyle: "short", timeStyle: "medium" });
    const facts = [time, KINDS[entry.kind] ?? entry.kind, entry.model ?? "unknown model"];
    summary.append(make("span", "review-kind", facts.join(" · ")));
    if (droppedIdea(entry)) summary.append(make("span", "answer-warning", "Had a good idea"));
    const body = make("div", "answer-body");
    body.append(make("p", "", entry.reason || "No reason given."));
    body.append(entry.ideas.length ? createIdeas(entry) : make("p", "hint", "No ideas were kept."));
    row.append(summary, body);
    return row;
  }

  function render() {
    const word = search.value.trim().toLowerCase();
    const textOf = (entry) =>
      [pairName(entry), entry.output && label(entry.output), entry.model, entry.reason]
        .concat(entry.ideas.map(({ name }) => name))
        .join(" ")
        .toLowerCase();
    const found = entries.filter((e) => FILTERS[filter.value](e) && textOf(e).includes(word));
    $("answers-summary").textContent =
      found.length > MOST
        ? `Newest ${MOST} of ${found.length}`
        : `${found.length} of ${entries.length}`;
    list.replaceChildren(...found.slice(0, MOST).map(createRow));
    if (!found.length) list.append(make("p", "hint", "No answers to show."));
  }

  // Both files are read again each time, because they change while playing.
  async function refresh() {
    try {
      const [log, itemText] = await Promise.all([
        load("./data/review/ideas.jsonl"),
        load("./data/items/starter.json"),
      ]);
      entries = log
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .reverse();
      items = new Map(JSON.parse(itemText).map((item) => [item.id, item]));
      render();
    } catch (err) {
      console.warn("the answers could not be read", err);
      $("answers-summary").textContent = "";
      list.replaceChildren(make("p", "hint", "The answers could not be read."));
    }
  }

  filter.addEventListener("change", render);
  search.addEventListener("input", render);
  $("answers-refresh").addEventListener("click", refresh);
  $("answers-button").addEventListener("click", async () => {
    await refresh();
    $("answers-dialog").showModal();
  });
}
