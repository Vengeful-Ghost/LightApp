import { clamp, colorName, css, hsvToRgb, rgbToHsv } from './color.js';

// Hue/saturation wheel. Emits 'input' while dragging and 'change' when released.
export class ColorWheel extends EventTarget {
  h = 0;
  s = 0;
  #dragging = false;

  constructor(root, label) {
    super();
    this.root = root;
    root.innerHTML = '<canvas aria-hidden="true"></canvas><span class="wheel-thumb" aria-hidden="true"></span>';
    this.canvas = root.querySelector('canvas');
    this.thumb = root.querySelector('.wheel-thumb');
    root.tabIndex = 0;
    root.setAttribute('role', 'slider');
    root.setAttribute('aria-label', label);
    root.setAttribute('aria-roledescription', 'color wheel');
    root.setAttribute('aria-valuemin', '0');
    root.setAttribute('aria-valuemax', '359');

    new ResizeObserver(() => this.#draw()).observe(root);
    root.addEventListener('pointerdown', (e) => {
      root.setPointerCapture(e.pointerId);
      this.#dragging = true;
      this.#pick(e);
    });
    root.addEventListener('pointermove', (e) => this.#dragging && this.#pick(e));
    const end = () => {
      if (!this.#dragging) return;
      this.#dragging = false;
      this.#emit('change');
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('keydown', (e) => this.#key(e));
  }

  get rgb() { return hsvToRgb(this.h, this.s, 1); }

  set(rgb) {
    const [h, s, v] = rgbToHsv(rgb);
    if (v > 0) this.s = s;
    if (v > 0 && s > 0) this.h = h;
    this.#place();
  }

  #pick(e) {
    const r = this.root.getBoundingClientRect();
    const x = (e.clientX - r.left) / (r.width / 2) - 1;
    const y = (e.clientY - r.top) / (r.height / 2) - 1;
    this.h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    this.s = Math.min(1, Math.hypot(x, y));
    this.#place();
    this.#emit('input');
  }

  #key(e) {
    const moves = { ArrowRight: [5, 0], ArrowLeft: [-5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    const big = e.shiftKey ? 3 : 1;
    this.h = (this.h + move[0] * big + 360) % 360;
    this.s = clamp(this.s + move[1] * big, 0, 1);
    this.#place();
    this.#emit('input');
    this.#emit('change');
  }

  #place() {
    const a = this.h * Math.PI / 180;
    const rgb = this.rgb;
    this.thumb.style.left = `${50 + Math.cos(a) * this.s * 50}%`;
    this.thumb.style.top = `${50 + Math.sin(a) * this.s * 50}%`;
    this.thumb.style.background = css(rgb);
    this.root.setAttribute('aria-valuenow', Math.round(this.h));
    this.root.setAttribute('aria-valuetext', `${colorName(rgb)}, hue ${Math.round(this.h)} degrees, saturation ${Math.round(this.s * 100)}%`);
  }

  #draw() {
    const size = Math.round(this.root.clientWidth * devicePixelRatio);
    if (!size || size === this.drawn) return;
    this.drawn = size;
    this.canvas.width = this.canvas.height = size;
    const ctx = this.canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const R = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - R;
        const dy = y + 0.5 - R;
        const d = Math.hypot(dx, dy);
        if (d > R) continue;
        const [r, g, b] = hsvToRgb((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, d / R, 1);
        const i = (y * size + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
        img.data[i + 3] = Math.min(1, R - d) * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  #emit(type) { this.dispatchEvent(new Event(type)); }
}
