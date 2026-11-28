// Downloads the pinned local models into data/model-cache and verifies their SHA-256.
//   npm run model:setup             -> Qwen2.5-1.5B-Instruct (default strategy)
//   npm run model:setup -- --all    -> also Qwen2.5-0.5B-Instruct (evaluation baseline)
import { loadModel } from "../lib/local-model.mjs";
import { MODELS, verifyModelFile } from "../lib/models.mjs";
const keys = process.argv.includes("--all") ? Object.keys(MODELS) : ["qwen2.5-1.5b"];
for (const k of keys) {
  console.log(`Loading ${MODELS[k].id}@${MODELS[k].revision.slice(0, 10)} …`);
  await loadModel(k);
  const v = verifyModelFile(k);
  if (!v.ok) throw Error(`${k}: ${v.reason}`);
  console.log(`${k}: weights verified (sha256 ${MODELS[k].sha256.slice(0, 16)}…)`);
}
