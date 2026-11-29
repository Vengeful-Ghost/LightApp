import { clamp, hsvToRgb, rgbToHsv } from './color.js';

// Turns microphone input into colors: bass hits shift the hue and flash brighter.
export class SoundSource {
  hue = 0;
  avg = 0;
  pulse = 0;
  lastBeat = 0;

  constructor(options) {
    this.options = options;
  }

  async start() {
    // Create the AudioContext before awaiting so it still counts as a user tap.
    this.ctx = new AudioContext();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      this.ctx.close();
      throw e;
    }
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.5;
    this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);
    this.bins = new Uint8Array(this.analyser.frequencyBinCount);
    await this.ctx.resume();
  }

  colorAt() {
    const { style, sensitivity, base } = this.options();
    this.analyser.getByteFrequencyData(this.bins);
    const bassEnd = Math.max(2, Math.round(160 / (this.ctx.sampleRate / this.analyser.fftSize)));
    let bass = 0;
    for (let i = 1; i <= bassEnd; i++) bass += this.bins[i];
    bass /= bassEnd;
    let level = 0;
    for (const b of this.bins) level += b;
    level /= this.bins.length;

    const now = performance.now();
    if (bass > 30 && bass > this.avg * (1.9 - sensitivity * 0.08) && now - this.lastBeat > 180) {
      this.lastBeat = now;
      this.pulse = 1;
      this.hue = (this.hue + 47) % 360;
    }
    this.avg = this.avg * 0.92 + bass * 0.08;
    this.pulse *= 0.86;

    const v = clamp(0.15 + Math.max(this.pulse, level / 90) * 0.85, 0, 1);
    if (style === 'color') {
      const [h, s] = rgbToHsv(base);
      return hsvToRgb(h, s, v);
    }
    return hsvToRgb(this.hue, 1, v);
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close();
  }
}
