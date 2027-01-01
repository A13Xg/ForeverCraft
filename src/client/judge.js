// Asks the server what a pair with no recipe makes (ADR 0012). Off when the server has no AI judge that can
// answer, also while all models are at their limit, or when the game runs from a plain file host.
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
    // Rejects when there is no answer.
    async ask(inputs) {
      try {
        const res = await fetch("./judge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inputs }),
        });
        if (!res.ok) throw new Error(`the judge: ${res.status}`);
        return await res.json();
      } finally {
        connection.refresh(); // the light shows how it went
      }
    },
  };
}
