// Whisper runs in its own thread, so the page stays responsive.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
env.allowLocalModels = false;
let recognize;
const files = new Map();
function progress(event) {
  if (event.status !== 'progress' || !event.total) return;
  files.set(event.file, [event.loaded, event.total]);
  let loaded = 0, total = 0;
  for (const [l, t] of files.values()) { loaded += l; total += t; }
  postMessage({ type: 'progress', loaded, total });
}
const large = { id: 'onnx-community/whisper-large-v3-turbo', name: 'Large v3 Turbo, Grafikkarte', device: 'webgpu' };
const small = { id: 'onnx-community/whisper-small', name: 'Small, ohne Grafikkarte', device: 'wasm', dtype: 'q8' };
const tiny = { id: 'onnx-community/whisper-tiny', name: 'Tiny, nur zur Technikprüfung', device: 'wasm', dtype: 'q8' };
async function plan(want) {
  if (want === 'tiny') return [tiny];
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (!adapter || adapter.info?.isFallbackAdapter) return [small];
  const type = adapter.features.has('shader-f16') ? 'q4f16' : 'q4';
  return [{ ...large, dtype: { encoder_model: type, decoder_model_merged: type } }, small];
}
const options = { language: 'german', task: 'transcribe' };
onmessage = async ({ data }) => {
  if (data.type === 'load') {
    let problem;
    for (const model of await plan(data.want)) {
      try {
        files.clear();
        recognize = await pipeline('automatic-speech-recognition', model.id, { device: model.device, dtype: model.dtype, progress_callback: progress });
        postMessage({ type: 'warm' });
        await recognize(new Float32Array(16000), options); // the first run compiles
        postMessage({ type: 'ready', name: model.name, problem });
        return;
      } catch (error) { problem = `${model.name}: ${error?.message ?? error}`; recognize = undefined; }
    }
    postMessage({ type: 'failed', problem });
  } else if (data.type === 'take') {
    try { const long = data.audio.length > 29 * 16000 ? { chunk_length_s: 30, stride_length_s: 5 } : { max_new_tokens: Math.min(400, 20 + Math.ceil(data.audio.length / 16000 * 10)) }; // never more text than anyone can say; stops endless repetition
      const { text } = await recognize(data.audio, { ...options, ...long }); postMessage({ type: 'text', id: data.id, text: text.trim() }); }
    catch (error) { postMessage({ type: 'text', id: data.id, error: String(error?.message ?? error) }); }
  }
};
