// Pinned local models (Hugging Face revision + SHA-256 of the ONNX weights, from the HF LFS metadata).
// The transformers.js cache path does not include the revision, so integrity is checked by hash.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

export const MODELS = {
  "qwen2.5-0.5b": {
    id: "onnx-community/Qwen2.5-0.5B-Instruct",
    revision: "22942cb7d7ba4cc81bb4673549ca4d4614469b5e",
    dtype: "q4",
    file: "onnx/model_q4.onnx",
    sha256: "09235a3b1c135cd04ef570e5053b5c079e028078a2cc5f76ba6a251e91bf3296",
    bytes: 786156820,
  },
  "qwen2.5-1.5b": {
    id: "onnx-community/Qwen2.5-1.5B-Instruct",
    revision: "d54957e3af1be04546436e874a60fe386041b244",
    dtype: "q4",
    file: "onnx/model_q4.onnx",
    sha256: "70c24509f760fed9a8f50391165c46a87660197028a42c4547763f1c173ddea6",
    bytes: 1787566590,
  },
};

export const cacheDir = () => path.resolve(process.env.MODEL_CACHE_DIR || "data/model-cache");

const verified = new Map();
export function verifyModelFile(key) {
  const m = MODELS[key];
  // transformers.js stores pinned revisions under <id>/<revision>/; older caches used <id>/ directly.
  const pinned = path.join(cacheDir(), m.id, m.revision, m.file);
  const file = fs.existsSync(pinned) ? pinned : path.join(cacheDir(), m.id, m.file);
  if (!fs.existsSync(file)) return { ok: false, reason: "missing", file };
  const stat = fs.statSync(file);
  const cacheKey = file + ":" + stat.size + ":" + stat.mtimeMs;
  if (verified.has(cacheKey)) return verified.get(cacheKey);
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  const buf = Buffer.allocUnsafe(8 * 1024 * 1024);
  let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
  fs.closeSync(fd);
  const digest = hash.digest("hex");
  const res = digest === m.sha256 ? { ok: true, file } : { ok: false, reason: "sha256-mismatch", file, digest };
  verified.set(cacheKey, res);
  return res;
}
