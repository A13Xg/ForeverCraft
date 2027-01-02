// Asks the server what a pair with no recipe makes (ADR 0012). Off when the server has no AI judge that can
// answer, also while all models are at their limit, or when the game runs from a plain file host.
const LINES = "application/x-ndjson";

// Reads the reply: a line for each stage, which goes to `onStage`, and then the answer. A pair that is
// already known comes back at once as plain JSON.
async function readReply(res, onStage) {
  if (!res.headers.get("content-type")?.startsWith(LINES)) return [res.status, await res.json()];
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error("the connection was lost");
    const lines = (rest + value).split("\n");
    rest = lines.pop();
    for (const line of lines.map((text) => JSON.parse(text))) {
      if (line.status) return [line.status, line.body];
      onStage(line);
    }
  }
}

export function createJudge(connection) {
  return {
    get isOn() {
      return connection.get().judge.judge === true;
    },
    // True when there is a judge, but it is known that it cannot answer now: all models are at their limit,
    // no key is valid, or the server is gone. So there is nothing to wait for.
    get isOut() {
      const { judge, state } = connection.get().judge;
      return !judge && ["limit", "down"].includes(state);
    },
    // Resolves to { kind, output, item, recipe }, with a null output when the pair makes nothing.
    // Rejects when there is no answer. `onStage` gets { stage, model } for each step of the AI.
    async ask(inputs, onStage) {
      try {
        const res = await fetch("./judge", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: `${LINES}, application/json` },
          body: JSON.stringify({ inputs }),
        });
        if (!res.ok) throw new Error(`the judge: ${res.status}`);
        const [status, answer] = await readReply(res, onStage);
        if (status !== 200) throw new Error(`the judge: ${status}`);
        return answer;
      } finally {
        connection.refresh(); // the light shows how it went
      }
    },
  };
}
