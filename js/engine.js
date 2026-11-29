import { css, mix } from './color.js';

// An animation is { id, name, loop, steps: [{ color: [r,g,b], fade: ms, hold: ms }] }.
// Each step fades from the previous step's color into its own, then holds it.
export const totalLength = (anim) => anim.steps.reduce((t, s) => t + s.fade + s.hold, 0);

const ease = (t) => t * t * (3 - 2 * t);

export function colorAt(anim, t) {
  const { steps } = anim;
  const n = steps.length;
  const total = totalLength(anim);
  if (total <= 0) return steps[0].color;
  let local = anim.loop ? t % total : Math.min(t, total);
  for (let i = 0; i < n; i++) {
    const s = steps[i];
    if (local < s.fade) return mix(steps[(i - 1 + n) % n].color, s.color, ease(local / s.fade));
    local -= s.fade;
    if (local < s.hold) return s.color;
    local -= s.hold;
  }
  return steps[n - 1].color;
}

export function gradient(anim) {
  const { steps } = anim;
  const n = steps.length;
  const total = totalLength(anim);
  if (total <= 0) return css(steps[0].color);
  const stops = [];
  let t = 0;
  steps.forEach((s, i) => {
    const pct = (ms) => `${((ms / total) * 100).toFixed(2)}%`;
    stops.push(`${css(s.fade ? steps[(i - 1 + n) % n].color : s.color)} ${pct(t)}`);
    stops.push(`${css(s.color)} ${pct(t + s.fade)}`);
    t += s.fade + s.hold;
    stops.push(`${css(s.color)} ${pct(t)}`);
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function seconds(ms) {
  if (ms >= 60000) return `${Math.round(ms / 60000)} min`;
  const s = ms / 1000;
  return `${Number.isInteger(s) ? s : s.toFixed(1)} s`;
}

export const fromAnimation = (anim) => ({
  id: anim.id,
  get name() { return anim.name; },
  get loop() { return anim.loop; },
  length: () => totalLength(anim),
  colorAt: (t) => colorAt(anim, t),
});

// Plays one source at a time; a source is { id, name, loop, length(), colorAt(t), stop?() }.
export class Player extends EventTarget {
  source = null;
  speed = 1;
  t = 0;
  #timer = 0;
  #last = 0;

  constructor(output) {
    super();
    this.output = output;
  }

  get playing() { return !!this.source; }

  play(source) {
    this.#halt();
    this.source = source;
    this.t = 0;
    this.#last = performance.now();
    this.#timer = setInterval(() => this.#tick(), 33);
    this.#tick();
    this.dispatchEvent(new Event('change'));
  }

  stop() {
    if (!this.source) return;
    this.#halt();
    this.dispatchEvent(new Event('change'));
  }

  setSpeed(speed) {
    this.speed = speed;
    this.dispatchEvent(new Event('change'));
  }

  #halt() {
    clearInterval(this.#timer);
    this.source?.stop?.();
    this.source = null;
  }

  #tick() {
    const now = performance.now();
    this.t += (now - this.#last) * this.speed;
    this.#last = now;
    const src = this.source;
    const length = src.length();
    if (!src.loop && this.t >= length) {
      const last = src.colorAt(length);
      this.output(last);
      this.dispatchEvent(new CustomEvent('finish', { detail: last }));
      this.stop();
      return;
    }
    this.output(src.colorAt(this.t));
    this.dispatchEvent(new CustomEvent('tick', { detail: this.t }));
  }
}
