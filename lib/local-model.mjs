import path from "node:path";
let loading;
export const localModelName = "onnx-community/Qwen2.5-0.5B-Instruct";
export async function loadLocalModel() {
  if (!loading)
    loading = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.cacheDir = path.resolve("data/model-cache");
      return pipeline("text-generation", localModelName, {
        dtype: "q4",
        device: "cpu",
      });
    })();
  try {
    return await loading;
  } catch (e) {
    loading = null;
    throw e;
  }
}
export async function generate(messages) {
  const model = await loadLocalModel();
  const output = await model(messages, {
    max_new_tokens: 240,
    do_sample: false,
    return_full_text: false,
  });
  const text = output[0].generated_text;
  return typeof text === "string" ? text : text.at(-1).content;
}
