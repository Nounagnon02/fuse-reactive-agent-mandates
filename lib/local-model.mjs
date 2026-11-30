// Local CPU inference with pinned models (transformers.js / ONNX Runtime).
// chooseOption() is CONSTRAINED decoding: a logits processor masks every token except the allowed
// option letters, so the model can only answer with one of the offered options.
import { MODELS, cacheDir, verifyModelFile } from "./models.mjs";

const loaded = new Map();

export async function loadModel(key = "qwen2.5-1.5b") {
  const m = MODELS[key];
  if (!m) throw Error("Unknown model " + key);
  if (!loaded.has(key))
    loaded.set(
      key,
      (async () => {
        const tf = await import("@huggingface/transformers");
        tf.env.cacheDir = cacheDir();
        const options = { revision: m.revision, cache_dir: cacheDir() };
        const tokenizer = await tf.AutoTokenizer.from_pretrained(m.id, options);
        const model = await tf.AutoModelForCausalLM.from_pretrained(m.id, { ...options, dtype: m.dtype, device: "cpu" });
        const check = verifyModelFile(key);
        if (!check.ok) throw Error(`Model weights do not match the pinned SHA-256 (${check.reason})`);
        return { tf, tokenizer, model, key, id: m.id, revision: m.revision };
      })().catch((e) => {
        loaded.delete(key);
        throw e;
      }),
    );
  return loaded.get(key);
}

export async function unloadModel(key) {
  const p = loaded.get(key);
  if (!p) return;
  loaded.delete(key);
  try {
    await (await p).model.dispose();
  } catch {}
}

function promptIds(tokenizer, messages) {
  const text = tokenizer.apply_chat_template(messages, { tokenize: false, add_generation_prompt: true });
  return tokenizer(text);
}

// Free generation (used only to reproduce the legacy prompt for comparison).
export async function generateFree(key, messages, maxNewTokens = 240) {
  const { tokenizer, model } = await loadModel(key);
  const inputs = promptIds(tokenizer, messages);
  const out = await model.generate({ ...inputs, max_new_tokens: maxNewTokens, do_sample: false });
  const n = inputs.input_ids.dims[1];
  return tokenizer.decode(out.slice(null, [n, null]).tolist()[0], { skip_special_tokens: true });
}

// Constrained single-token choice among `letters` (e.g. ["A","B","Z"]).
export async function chooseOption(key, messages, letters) {
  const { tf, tokenizer, model } = await loadModel(key);
  const ids = letters.map((l) => {
    const t = tokenizer.encode(l, { add_special_tokens: false });
    if (t.length !== 1) throw Error("Option letter is not a single token: " + l);
    return t[0];
  });
  class AllowOnly extends tf.LogitsProcessor {
    _call(inputIds, logits) {
      for (let i = 0; i < inputIds.length; ++i) {
        const d = logits[i].data;
        const keep = ids.map((t) => d[t]);
        d.fill(-Infinity);
        ids.forEach((t, k) => (d[t] = keep[k]));
      }
      return logits;
    }
  }
  const inputs = promptIds(tokenizer, messages);
  const out = await model.generate({
    ...inputs,
    max_new_tokens: 1,
    do_sample: false,
    logits_processor: [new AllowOnly()],
  });
  const n = inputs.input_ids.dims[1];
  const token = Number(out.slice(null, [n, null]).tolist()[0][0]);
  const idx = ids.indexOf(token);
  if (idx < 0) throw Error("Constrained decoding produced a token outside the allowed set");
  return letters[idx];
}
