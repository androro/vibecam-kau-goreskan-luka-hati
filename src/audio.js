// The only soundtrack source. Replace assets/soundtrack.mp3 to change the music.
export const SOUNDTRACK_SOURCE = './assets/soundtrack.mp3';

// Remove short encoder/recording silence at either edge, then overlap the seam.
// Keep the original file intact; this is performed once on the decoded PCM.
export function prepareLoop(context, input) {
  const rate = input.sampleRate, length = input.length;
  const step = Math.max(1, Math.round(rate * .01));
  const limit = Math.min(Math.floor(length / 5), Math.round(rate * .25));
  const channels = Array.from({length: input.numberOfChannels}, (_, i) => input.getChannelData(i));
  const silent = (a, b) => {
    let power = 0;
    for (const data of channels) for (let i = a; i < b; i++) power += data[i] * data[i];
    return power / ((b - a) * channels.length) < .004 ** 2;
  };
  let start = 0, end = length;
  while (start + step <= limit && silent(start, start + step)) start += step;
  while (length - end + step <= limit && silent(end - step, end)) end -= step;
  const overlap = Math.min(Math.round(rate * .012), Math.floor((end - start) / 4));
  if (overlap < 2) return input;
  const output = context.createBuffer(input.numberOfChannels, end - start - overlap, rate);
  for (let ch = 0; ch < channels.length; ch++) {
    const source = channels[ch], dest = output.getChannelData(ch);
    dest.set(source.subarray(start, end - overlap));
    for (let i = 0; i < overlap; i++) {
      const mix = i / (overlap - 1);
      dest[i] = source[end - overlap + i] * (1 - mix) + source[start + i] * mix;
    }
  }
  return output;
}

// Single global controller, one AudioContext and one looping source on success.
// Pause suspends the context; resume keeps the same source and sample position.
// Nothing in this class depends on a camera or a gesture/effect mode.
export class SoundEngine {
  constructor(onChange = () => {}, {source = SOUNDTRACK_SOURCE, volume = .45} = {}) {
    this.onChange = onChange; this.url = source; this.volume = volume;
    this.state = 'idle'; this.context = null; this.source = null;
    this.gain = null; this.analyser = null; this.samples = null;
    this.pending = null; this.abort = null; this.disposed = false;
    this.energy = 0; this.lastPulse = -Infinity;
  }
  update(state) { this.state = state; this.onChange(state); }
  setVolume(value) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.max(0, Math.min(1, value));
    if (this.gain) this.gain.gain.setTargetAtTime(this.volume, this.context.currentTime, .015);
  }
  start() {
    if (this.disposed) return Promise.resolve(false);
    if (this.pending) return this.pending;
    if (this.source && this.context?.state === 'running') { this.update('playing'); return Promise.resolve(true); }
    // Invoke resume directly in the user's click stack, before camera permission or fetch awaits.
    this.update('loading');
    return this.run(async () => {
      if (!this.context) {
        const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AudioContext) throw Error('Web Audio unavailable');
        this.context = new AudioContext();
        this.context.onstatechange = () => {
          if (!this.pending && this.source && !this.disposed) this.update(this.context?.state === 'running' ? 'playing' : 'paused');
        };
      }
      const context = this.context;
      await this.withTimeout(context.resume(), 8000, 'Audio playback blocked');
      if (this.disposed) return false;
      if (!this.source) {
        const abort = this.abort = new AbortController();
        let timer;
        let bytes;
        try {
          timer = setTimeout(() => abort.abort(), 15000);
          const response = await fetch(this.url, {signal: abort.signal});
          if (!response.ok) throw Error(`Soundtrack HTTP ${response.status}`);
          bytes = await response.arrayBuffer();
        } finally { clearTimeout(timer); this.abort = null; }
        const decoded = await context.decodeAudioData(bytes);
        if (this.disposed) return false;
        const source = context.createBufferSource();
        source.buffer = prepareLoop(context, decoded); source.loop = true;
        const analyser = context.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = .65;
        const gain = context.createGain(); gain.gain.value = this.volume;
        source.connect(analyser); analyser.connect(gain); gain.connect(context.destination);
        this.source = source; this.analyser = analyser; this.gain = gain;
        this.samples = new Uint8Array(analyser.frequencyBinCount);
        source.start();
      }
      this.update(context.state === 'running' ? 'playing' : 'paused');
      return this.state === 'playing';
    });
  }
  pause() {
    if (this.disposed) return Promise.resolve(false);
    if (this.pending) return this.pending;
    if (!this.context || !this.source) return Promise.resolve(false);
    this.update('loading');
    return this.run(async () => { await this.withTimeout(this.context.suspend(), 8000, 'Audio pause failed'); if (!this.disposed) this.update('paused'); return false; });
  }
  toggle() { return this.state === 'playing' ? this.pause() : this.start(); }
  run(action) {
    // No concurrent decode, start, or resume operations, even on rapid repeated clicks.
    const pending = action().catch(async error => {
      if (this.disposed) return false;
      console.warn('VibeCam soundtrack:', error.message);
      await this.release();
      if (!this.disposed) this.update('error');
      return false;
    }).finally(() => { if (this.pending === pending) this.pending = null; });
    this.pending = pending; return pending;
  }
  withTimeout(promise, ms, message) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Error(message)), ms); })]).finally(() => clearTimeout(timer));
  }
  // Low-frequency response from the real soundtrack, no additional audio sources.
  // Sample at most 30 Hz and reuse the typed array; return null for visual-only rhythm.
  pulse(now) {
    if (this.state !== 'playing' || this.context?.state !== 'running' || !this.analyser || this.volume === 0) return null;
    if (now - this.lastPulse >= 33) {
      this.lastPulse = now; this.analyser.getByteFrequencyData(this.samples);
      const binHz = this.context.sampleRate / this.analyser.fftSize;
      const max = Math.max(2, Math.ceil(200 / binHz));
      let sum = 0; for (let i = 1; i < max; i++) sum += this.samples[i];
      const target = Math.max(0, Math.min(1, (sum / (max - 1) - 70) / 185));
      this.energy += (target - this.energy) * (target > this.energy ? .65 : .18);
    }
    return this.energy;
  }
  async release() {
    this.abort?.abort(); this.abort = null;
    const context = this.context, source = this.source;
    this.context = this.source = this.gain = this.analyser = this.samples = null;
    this.energy = 0; this.lastPulse = -Infinity;
    if (context) context.onstatechange = null;
    try { source?.stop(); source?.disconnect(); } catch {}
    try { if (context && context.state !== 'closed') await context.close(); } catch {}
  }
  dispose() { this.disposed = true; return this.release(); }
}
