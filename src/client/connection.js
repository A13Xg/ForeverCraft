// Watches the connection for the lights (FR-7): the network, the server, and the AI judge (ADR 0013).
// One request to the server answers for both the server and the judge.
const SLOW = 200; // ms that the server may take before its light turns orange
const TIMEOUT = 2000;
const EVERY = { checking: 1000, offline: 5000, online: 15000 }; // ms between two looks

export async function createConnection() {
  const listeners = new Set();
  let now;
  let timer;
  let looking = null;
  let next = null;

  async function look() {
    const start = performance.now();
    let server;
    let judge = { judge: false, state: "down" };
    try {
      const res = await fetch("./judge/status", { signal: AbortSignal.timeout(TIMEOUT) });
      server = performance.now() - start < SLOW ? "ready" : "slow";
      // A plain file host has no judge, and answers 404. A proxy answers 502 when the server is gone.
      if (res.status >= 500) server = "down";
      else judge = res.ok ? await res.json() : { judge: false, state: "off" };
    } catch {
      server = "down";
    }
    const latency = server === "down" ? null : Math.round(performance.now() - start);
    now = { network: navigator.onLine ? "ready" : "down", server, latency, judge };
    for (const listener of listeners) listener(now);
    const isOffline = now.network === "down" || server === "down";
    const pace = judge.state === "checking" ? "checking" : isOffline ? "offline" : "online";
    clearTimeout(timer);
    timer = setTimeout(refresh, EVERY[pace]);
  }

  // Looks now. A look that is on its way may have missed what just happened, so then it looks once more.
  function refresh() {
    if (!looking) return (looking = look().finally(() => (looking = null)));
    next ??= looking.then(() => {
      next = null;
      return refresh();
    });
    return next;
  }

  window.addEventListener("online", refresh);
  window.addEventListener("offline", refresh);
  await refresh();
  return {
    refresh,
    get: () => now,
    // Calls `listener` with the state now and after every look.
    watch(listener) {
      listeners.add(listener);
      listener(now);
    },
  };
}
