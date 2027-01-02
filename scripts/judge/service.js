// The judge behind the game (ADR 0012): answers POST /judge, and saves what the AI finds.
import { addBatch } from "../../src/core/content.js";
import { judgePair, lookUp, settle } from "../../src/core/judge.js";
import { pairKey } from "../../src/core/resolver.js";
import { formatContent, parseTexts, readTexts, writeTexts } from "../content-files.js";
import { collectIdeas } from "./ideas.js";
import { isJson, readBody } from "../request.js";

const today = () => new Date().toISOString().slice(0, 10);

// `handle` takes POST /judge with { inputs: [id, id] }. It resolves to [status, body], where the body of an
// answer is { kind, output, reason, item, recipe }. Meanwhile `onStage` gets { stage, model } for each step
// of the AI: those of createAsk, and "checking" when there is an answer. `getStatus` is for the lights in the game (health.js).
// `ask` asks the AI (createAsk), and `dailyLimit` caps its requests while the server runs.
export function createJudge({ dataDir, ask, health, dailyLimit = 200, log = console.log }) {
  const waiting = new Map(); // pair key to the work on it, so two players cost one request
  let used = { day: today(), count: 0 };

  const read = () => parseTexts(readTexts(dataDir));

  function isAtLimit() {
    if (used.day !== today()) used = { day: today(), count: 0 };
    return used.count >= dailyLimit;
  }

  function getStatus() {
    const status = health?.getStatus() ?? { judge: true, state: "ready", model: null, skipped: [] };
    if (!isAtLimit()) return status;
    const retryAt = Date.parse(`${used.day}T24:00:00Z`);
    return { ...status, judge: false, state: "limit", retryAt };
  }

  async function countedAsk(...args) {
    if (isAtLimit()) throw Object.assign(new Error("daily limit"), { isLimit: true });
    used.count++;
    return ask(...args);
  }

  async function decide(content, inputs, onStage) {
    const key = pairKey(inputs);
    const known = lookUp(content, inputs);
    const ideas = collectIdeas(async (...args) => {
      const answer = await countedAsk(...args, onStage);
      onStage({ stage: "checking" });
      return answer;
    });
    const answer = known ?? (await judgePair(content, inputs, ideas.ask));
    // The files may have changed while the model was thinking. Nothing below waits, so they cannot now.
    const now = answer === known ? content : read();
    const result = settle(now, inputs, answer);
    const { kind, output, reason = "" } = result;
    let saved = now;
    if (kind !== "known") {
      saved = addBatch(now, result.batch).content;
      writeTexts(dataDir, formatContent(saved));
      ideas.save(dataDir, inputs, result);
      log(`The judge: ${key} = ${output ?? "nothing"} (${kind}). ${reason}`);
    }
    if (output === null) return { kind: "nothing", output, reason };
    const item = saved.items.find(({ id }) => id === output);
    const recipe = saved.recipes.find((r) => pairKey(r.inputs) === key);
    return { kind, output, reason, item, recipe };
  }

  // Starts on a pair. A player who joins later first hears the stage it is at.
  function start(key, content, inputs) {
    const work = { listeners: new Set(), last: null };
    const onStage = (stage) => {
      work.last = stage;
      for (const listener of work.listeners) listener(stage);
    };
    work.answer = decide(content, inputs, onStage).finally(() => waiting.delete(key));
    waiting.set(key, work);
    return work;
  }

  async function handle(req, onStage = () => {}) {
    if (!isJson(req)) return [415, { error: "expected application/json" }];
    let inputs;
    let content;
    try {
      ({ inputs } = await readBody(req));
      if (!Array.isArray(inputs)) throw new Error("expected inputs");
      content = read();
      lookUp(content, inputs); // throws when it is not a pair of known items
    } catch (err) {
      return [400, { error: err.message }];
    }
    const key = pairKey(inputs);
    const work = waiting.get(key) ?? start(key, content, inputs);
    work.listeners.add(onStage);
    if (work.last) onStage(work.last);
    try {
      return [200, await work.answer];
    } catch (err) {
      log(`The judge could not answer ${key}: ${err.message}`);
      // The reason can hold details of the provider, so it stays in the log.
      return err.isLimit ? [429, { error: "limit" }] : [502, { error: "no answer" }];
    }
  }

  return { handle, getStatus };
}
