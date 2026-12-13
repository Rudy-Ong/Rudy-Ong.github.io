/**
 * Runs a small quantized Whisper model inside the browser (transformers.js,
 * WebAssembly). The model files are downloaded once from the Hugging Face hub
 * and cached by the browser; the audio itself never leaves the page.
 */

import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

export const MODEL = 'onnx-community/whisper-base';

env.allowLocalModels = false;

let asr: AutomaticSpeechRecognitionPipeline | null = null;

type In = { type: 'load' } | { type: 'transcribe'; id: number; audio: Float32Array };

self.onmessage = async (event: MessageEvent<In>) => {
  const msg = event.data;
  try {
    if (msg.type === 'load') {
      if (!asr) {
        // Typed loosely: the full option union is too large for tsc.
        const make = pipeline as unknown as (task: string, model: string, opts: object) => Promise<AutomaticSpeechRecognitionPipeline>;
        asr = (await make('automatic-speech-recognition', MODEL, {
          dtype: 'q8',
          device: 'wasm',
          progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
            if (p.status === 'progress' && p.file && p.total) {
              self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded ?? 0, total: p.total });
            }
          },
        }));
      }
      self.postMessage({ type: 'ready' });
    } else if (msg.type === 'transcribe') {
      if (!asr) throw new Error('model not loaded');
      const out = await asr(msg.audio, { language: 'japanese', task: 'transcribe' });
      const text = Array.isArray(out) ? out.map((o) => o.text).join('') : out.text;
      self.postMessage({ type: 'text', id: msg.id, text });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.type === 'transcribe' ? msg.id : undefined, message: String(err) });
  }
};
