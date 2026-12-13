/** Main-thread side of the in-browser Whisper engine. */

export interface SpeechModel {
  /** Download (first time) and start the model. onProgress gets 0..1. */
  load(onProgress: (fraction: number) => void): Promise<void>;
  transcribe(audio: Float32Array): Promise<string>;
}

export function whisperUsable(): boolean {
  return typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined'
    && !!navigator.mediaDevices?.getUserMedia && typeof AudioContext !== 'undefined';
}

export function createWhisper(): SpeechModel {
  let worker: Worker | null = null;
  let loading: Promise<void> | null = null;
  let nextId = 0;
  const waiting = new Map<number, { ok: (t: string) => void; fail: (e: Error) => void }>();
  const files = new Map<string, { loaded: number; total: number }>();

  const start = (onProgress: (f: number) => void): Promise<void> =>
    new Promise((resolve, reject) => {
      worker = new Worker(new URL('./whisper-worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = (e) => reject(new Error(e.message || 'worker failed'));
      worker.onmessage = (event: MessageEvent) => {
        const m = event.data as { type: string; id?: number; text?: string; message?: string; file?: string; loaded?: number; total?: number };
        if (m.type === 'progress' && m.file) {
          files.set(m.file, { loaded: m.loaded ?? 0, total: m.total ?? 0 });
          let loaded = 0;
          let total = 0;
          for (const f of files.values()) { loaded += f.loaded; total += f.total; }
          if (total) onProgress(loaded / total);
        } else if (m.type === 'ready') {
          resolve();
        } else if (m.type === 'text' && m.id !== undefined) {
          waiting.get(m.id)?.ok(m.text ?? '');
          waiting.delete(m.id);
        } else if (m.type === 'error') {
          if (m.id === undefined) reject(new Error(m.message));
          else { waiting.get(m.id)?.fail(new Error(m.message)); waiting.delete(m.id); }
        }
      };
      worker.postMessage({ type: 'load' });
    });

  return {
    load(onProgress) {
      loading ??= start(onProgress).catch((e: unknown) => {
        loading = null;
        worker?.terminate();
        worker = null;
        throw e;
      });
      return loading;
    },
    transcribe(audio) {
      if (!worker) return Promise.reject(new Error('model not loaded'));
      const id = nextId++;
      return new Promise((ok, fail) => {
        waiting.set(id, { ok, fail });
        worker!.postMessage({ type: 'transcribe', id, audio }, [audio.buffer]);
      });
    },
  };
}
