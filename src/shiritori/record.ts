/**
 * Records one short word from the mic and returns it as 16 kHz mono samples,
 * the format Whisper expects. Stops by itself after the speaker goes quiet,
 * after a few seconds, or when stop() is called.
 */

export interface Recording {
  stop(): void;
  done: Promise<Float32Array>;
}

const SAMPLE_RATE = 16000;

export async function recordWord(maxMs = 4000, quietMs = 800): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);

  let heardVoice = false;
  let quietSince = 0;
  const level = new Float32Array(analyser.fftSize);
  const started = performance.now();
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(level);
    let sum = 0;
    for (const v of level) sum += v * v;
    const rms = Math.sqrt(sum / level.length);
    const now = performance.now();
    if (rms > 0.02) { heardVoice = true; quietSince = 0; }
    else if (heardVoice && !quietSince) quietSince = now;
    if (now - started > maxMs || (heardVoice && quietSince && now - quietSince > quietMs)) stop();
  }, 50);

  const done = new Promise<Float32Array>((resolve, reject) => {
    recorder.onstop = async () => {
      try {
        const blob = new Blob(chunks, { type: recorder.mimeType });
        const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
        const length = Math.max(1, Math.ceil(decoded.duration * SAMPLE_RATE));
        const offline = new OfflineAudioContext(1, length, SAMPLE_RATE);
        const src = offline.createBufferSource();
        src.buffer = decoded;
        src.connect(offline.destination);
        src.start();
        const rendered = await offline.startRendering();
        resolve(rendered.getChannelData(0).slice());
      } catch (e) {
        reject(e);
      } finally {
        void ctx.close();
      }
    };
  });

  let stopped = false;
  function stop(): void {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    if (recorder.state !== 'inactive') recorder.stop();
  }

  recorder.start();
  return { stop, done };
}
