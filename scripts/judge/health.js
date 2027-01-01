// Which providers and models can be asked, and how the judge is doing (ADR 0013). Keys and models are
// checked once at startup, for free. What is refused or gone is skipped until the program stops.
const TIMEOUT_MS = 5000;
const REST_MS = 6 * 60 * 60 * 1000; // how long a model at its limit is left alone

async function get(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  // Gemini answers 400 to a bad key, and the others 401.
  const isRefused = res.status === 401 || (res.status === 400 && /api key/i.test(text));
  return { status: res.status, isRefused, text };
}

// Asks a provider about its key and models. Resolves to { isRefused, missing }. Any other trouble, such as a
// timeout, proves nothing, so the provider stays in.
async function look({ apiKey, models, modelsUrl, keyUrl, authorize }) {
  const headers = authorize?.(apiKey) ?? { authorization: `Bearer ${apiKey}` };
  if (keyUrl) {
    // OpenRouter shows its models to everybody, so the key has its own address.
    const [key, list] = await Promise.all([get(keyUrl, headers), get(modelsUrl, {})]);
    const known = list.status === 200 ? JSON.parse(list.text).data.map(({ id }) => id) : models;
    return { isRefused: key.isRefused, missing: models.filter((model) => !known.includes(model)) };
  }
  const found = await Promise.all(
    models.map((model) => get(`${modelsUrl}/${encodeURIComponent(model)}`, headers)),
  );
  return {
    isRefused: found.some(({ isRefused }) => isRefused),
    missing: models.filter((_, i) => found[i].status === 404),
  };
}

export function createHealth(providers) {
  const problems = new Map(); // a provider, or provider/model, to why it is skipped
  const resting = new Map(); // a provider/model at its limit, to when it may be tried again
  for (const { name, apiKey, keyName } of providers) {
    if (!apiKey) problems.set(name, `${keyName} is empty`);
  }
  let ready = Promise.resolve();
  let isChecking = false;
  let isDown = false; // the last question got no answer
  let served = null; // the provider/model that answered last

  // Why a model is skipped, with a null problem when it is not. Only a model at its limit has a `retryAt`.
  const judgeModel = (name, model) => {
    const id = `${name}/${model}`;
    const problem = problems.get(name) ?? problems.get(id);
    if (problem) return { problem, retryAt: null };
    const until = resting.get(id);
    return until > Date.now()
      ? { problem: "limit reached", retryAt: until }
      : { problem: null, retryAt: null };
  };
  const order = () =>
    providers.flatMap(({ name, models }) =>
      models.map((model) => ({ name, model: `${name}/${model}`, ...judgeModel(name, model) })),
    );
  // What is skipped and why. A provider with a bad key is named once, and not for each of its models.
  const skipped = (list) => {
    const all = list
      .filter(({ problem }) => problem)
      .map(({ name, model, problem, retryAt }) => ({
        what: problems.has(name) ? name : model,
        problem,
        retryAt,
      }));
    return [...new Map(all.map((entry) => [entry.what, entry])).values()];
  };
  // True when nobody can be asked, and at least one only because of its limit.
  const isAtLimit = (list = order()) =>
    list.every(({ problem }) => problem) && list.some(({ retryAt }) => retryAt);
  const refuseKey = ({ name, keyName }) => problems.set(name, `${keyName} is not valid`);

  async function checkAll() {
    await Promise.all(
      // A provider can be in the list many times, and is asked once.
      [...Map.groupBy(providers, ({ name }) => name).values()]
        .map((same) => ({ ...same[0], models: same.flatMap(({ models }) => models) }))
        .filter(({ apiKey }) => apiKey)
        .map(async (provider) => {
          const { isRefused, missing } = await look(provider).catch(() => ({ missing: [] }));
          if (isRefused) refuseKey(provider);
          for (const model of missing) {
            problems.set(
              `${provider.name}/${model}`,
              "this model does not exist, or the key has no access",
            );
          }
        }),
    );
    isChecking = false;
  }

  return {
    // Starts the check. Questions wait for it, so that none goes to a bad key.
    check() {
      isChecking = true;
      ready = checkAll();
      return ready;
    },
    // Resolves to the providers that can be asked, each with the models that can.
    async getUsable() {
      await ready;
      return providers
        .map((p) => ({
          ...p,
          models: p.models.filter((model) => !judgeModel(p.name, model).problem),
        }))
        .filter(({ models }) => models.length);
    },
    refuseKey,
    // Leaves models alone that have no questions or credit left. After that, the next question tries them.
    rest({ name }, models) {
      for (const model of models) resting.set(`${name}/${model}`, Date.now() + REST_MS);
    },
    isAtLimit: () => isAtLimit(),
    setServed(model) {
      [served, isDown] = [model, false];
    },
    setDown() {
      isDown = true;
    },
    // `state` is checking, ready, fallback (not the first choice), limit (all are at theirs, and `retryAt` is
    // when the first may be tried again), or down. It never holds a key, or what a provider
    // said, because the game shows it.
    getStatus() {
      const list = order();
      const usable = list.filter(({ problem }) => !problem);
      const model = (usable.find((entry) => entry.model === served) ?? usable[0])?.model ?? null;
      // The first choice is the first one with a key. The default list names providers that many do without.
      const withKey = new Set(providers.filter(({ apiKey }) => apiKey).map(({ name }) => name));
      const first = list.find(({ name }) => withKey.has(name))?.model;
      let state = model === first ? "ready" : "fallback";
      if (isDown || !usable.length) state = "down";
      const isLimit = isAtLimit(list);
      if (isLimit) state = "limit";
      if (isChecking) state = "checking";
      const retryAt = isLimit ? Math.min(...list.map((entry) => entry.retryAt ?? Infinity)) : null;
      return { judge: usable.length > 0, state, model, retryAt, skipped: skipped(list) };
    },
    // The order in words, for the terminal.
    describe() {
      const list = order();
      const asked = list.filter(({ problem }) => !problem);
      return [
        `The judge asks ${asked.map(({ model }) => model).join(", then ") || "nobody"}.`,
        ...skipped(list).map(({ what, problem }) => `Skipped ${what}: ${problem}.`),
      ].join("\n");
    },
  };
}
