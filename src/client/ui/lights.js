// The three connection lights next to the (i), and their details in the info window (FR-7, ADR 0013).
// Each state has its own sign and words, so colour is never the only signal.
const SIGNS = {
  ready: ["good", "●"],
  fallback: ["fair", "◐"],
  slow: ["slow", "▲"],
  down: ["bad", "✕"],
  limit: ["bad", "✕"],
  checking: ["none", "○"],
  off: ["none", "○"],
};
const WORDS = {
  ready: "working",
  slow: "slow",
  down: "not reachable",
};
const JUDGE_WORDS = {
  ...WORDS,
  fallback: "using a fallback",
  down: "not answering",
  limit: "limit reached",
  checking: "checking the keys",
  off: "off",
};

// Such as ", next try after 14:30", in the time of the player.
const nextTry = (retryAt) =>
  retryAt
    ? `, next try after ${new Date(retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
    : "";

export function mountLights({ connection }) {
  const $ = (id) => document.getElementById(id);

  function show(id, label, state, words) {
    const [look, sign] = SIGNS[state];
    const light = $(`light-${id}`);
    light.className = `light light-${look}`;
    light.textContent = sign;
    light.title = `${label}: ${words}`;
    light.setAttribute("aria-label", light.title);
    $(`info-${id}`).textContent = `${sign} ${words[0].toUpperCase()}${words.slice(1)}`;
  }

  connection.watch(({ network, server, latency, judge }) => {
    show("network", "Network", network, WORDS[network]);
    const time = latency === null ? "" : ` (${latency} ms)`;
    show("server", "Server", server, WORDS[server] + time);
    const isNamed = judge.model && ["ready", "fallback"].includes(judge.state);
    const more = isNamed ? `: ${judge.model}` : nextTry(judge.retryAt);
    show("judge", "AI", judge.state, JUDGE_WORDS[judge.state] + more);
    const skipped = judge.skipped ?? [];
    $("info-skipped").hidden = skipped.length === 0;
    $("info-skipped").replaceChildren(
      ...skipped.map(({ what, problem, retryAt }) => {
        const line = document.createElement("li");
        line.textContent = `Skipped ${what}: ${problem}${nextTry(retryAt)}`;
        return line;
      }),
    );
  });
  $("info-button").addEventListener("click", connection.refresh);
}
