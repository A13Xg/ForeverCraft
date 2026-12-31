// npm run judge -- fox brick: asks the AI judge what a pair makes (ADR 0011).
//   npm run judge -- fox brick             asks, and shows the answer. Costs one request.
//   npm run judge -- fox brick --save      also puts it in the game, waiting for review
//   npm run judge -- fox brick --prompt    only shows what would be sent
// JUDGE_PROVIDER picks who is asked. Its API key comes from the environment or .env (see .env.example).
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { addBatch } from "../src/core/content.js";
import { judgePair, lookUp } from "../src/core/judge.js";
import { DATA_DIR, formatContent, parseTexts, readTexts, writeTexts } from "./content-files.js";
import { buildPrompt } from "./judge/prompt.js";
import { chooseProvider, createAsk } from "./judge/providers.js";

const ENV_FILE = fileURLToPath(new URL("../.env", import.meta.url));

const readContent = () => parseTexts(readTexts(DATA_DIR));

function showPrompt(content, inputs, provider) {
  const known = lookUp(content, inputs);
  if (known)
    console.log(`Already known, so this would not be sent: ${known.output ?? "nothing"}\n`);
  const { system, question } = buildPrompt(content, inputs);
  console.log(`${system}\n\n---\n\n${question}\n\n---\n\nTo ${provider.name}:`);
  const request = provider.api.buildRequest(content, inputs, provider);
  const settings = { ...request, system: undefined, messages: undefined }; // both are shown above
  console.log(JSON.stringify(settings, null, 2));
}

const showUsage = (usage, model) =>
  console.log(
    `${model}: ${usage.input} new tokens in, ${usage.cached} read from cache, ` +
      `${usage.written} written to cache, ${usage.output} out`,
  );

async function run() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE); // keeps variables that are already set
  const { values, positionals: inputs } = parseArgs({
    allowPositionals: true,
    options: { save: { type: "boolean" }, prompt: { type: "boolean" } },
  });
  if (inputs.length !== 2) throw new Error("Usage: npm run judge -- item item [--save | --prompt]");
  const provider = chooseProvider();
  if (values.prompt) return showPrompt(readContent(), inputs, provider);
  const ask = (content) => createAsk(provider, { onUsage: showUsage })(content, inputs);
  const { kind, output, reason, batch } = await judgePair(readContent(), inputs, ask);
  console.log(
    `${inputs.join(" + ")} = ${output ?? "nothing"} (${kind})${reason ? `: ${reason}` : ""}`,
  );
  if (batch?.items?.length) console.log(JSON.stringify(batch.items[0]));
  if (!values.save || !batch) return;
  // Read again: the files may have changed while the model was answering.
  writeTexts(DATA_DIR, formatContent(addBatch(readContent(), batch).content));
  console.log(output ? "Saved. It waits for review." : "Saved as a pair that makes nothing.");
}

run().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
