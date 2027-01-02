// npm run judge -- fox brick: asks the AI judge what a pair makes (ADR 0011).
//   npm run judge -- fox brick             asks, and shows the answer. Costs one to three requests.
//   npm run judge -- fox brick --save      also puts it in the game, waiting for review
//   npm run judge -- fox brick --prompt    only shows what would be sent
// JUDGE_FALLBACK picks who is asked. Keys come from the environment or .env (see .env.example).
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { addBatch } from "../src/core/content.js";
import { judgePair, lookUp, settle } from "../src/core/judge.js";
import {
  DATA_DIR,
  ENV_FILE,
  formatContent,
  parseTexts,
  readTexts,
  writeTexts,
} from "./content-files.js";
import { buildPrompt } from "./judge/prompt.js";
import { createHealth } from "./judge/health.js";
import { collectIdeas } from "./judge/ideas.js";
import { chooseProviders, createAsk } from "./judge/providers.js";

const readContent = () => parseTexts(readTexts(DATA_DIR));

function showPrompt(content, inputs, providers) {
  const provider = providers.find(({ apiKey }) => apiKey) ?? providers[0];
  const known = lookUp(content, inputs);
  if (known)
    console.log(`Already known, so this would not be sent: ${known.output ?? "nothing"}\n`);
  const { system, question } = buildPrompt(content, inputs);
  console.log(
    `${system}\n\n---\n\n${question}\n\n---\n\n${createHealth(providers).describe()}\n\nFirst, to ${provider.name}:`,
  );
  const models = provider.models.slice(0, provider.maxModels ?? 1);
  const request = provider.api.buildRequest(content, inputs, [], { ...provider, models });
  const settings = { ...request, system: undefined, messages: undefined }; // both are shown above
  console.log(JSON.stringify(settings, null, 2));
}

const showUsage = (usage, model) =>
  console.log(
    `${model}: ${usage.input} new tokens in, ${usage.cached} read from cache, ` +
      `${usage.written} written to cache, ${usage.output} out`,
  );

const showFallback = (err, next) => console.log(`${err.message}\nAsking ${next} instead.`);

async function run() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE); // keeps variables that are already set
  const { values, positionals: inputs } = parseArgs({
    allowPositionals: true,
    options: { save: { type: "boolean" }, prompt: { type: "boolean" } },
  });
  if (inputs.length !== 2) throw new Error("Usage: npm run judge -- item item [--save | --prompt]");
  const providers = chooseProviders();
  if (values.prompt) return showPrompt(readContent(), inputs, providers);
  const health = createHealth(providers);
  await health.check();
  if (health.getStatus().state !== "ready") console.log(health.describe());
  const ideas = collectIdeas(
    createAsk(providers, { health, onUsage: showUsage, onFallback: showFallback }),
  );
  const onNote = (note) => console.log(`\nLooking again. ${note}\n`);
  const answer = await judgePair(readContent(), inputs, ideas.ask, { onNote });
  // Read again: the files may have changed while the model was answering.
  const result = settle(readContent(), inputs, answer);
  const { kind, output, reason, batch } = result;
  console.log(
    `${inputs.join(" + ")} = ${output ?? "nothing"} (${kind})${reason ? `: ${reason}` : ""}`,
  );
  if (batch?.items?.length) console.log(JSON.stringify(batch.items[0]));
  if (!values.save || !batch) return;
  writeTexts(DATA_DIR, formatContent(addBatch(readContent(), batch).content));
  ideas.save(DATA_DIR, inputs, result);
  console.log(output ? "Saved. It waits for review." : "Saved as a pair that makes nothing.");
}

run().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
