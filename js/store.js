const KEY = 'lumen.v1';

const defaults = () => ({
  state: { power: true, mode: 'color', rgb: [255, 140, 60], brightness: 80, white: 3, tone: 128, scene: 1 },
  settings: {
    speed: 1, musicStyle: 'rainbow', sensitivity: 6, livePreview: true,
    volume: 16, eq: 0, timer: { on: false, onAt: '07:00', offAt: '23:00' },
  },
  favorites: [],
  animations: [],
});

function load() {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
    return {
      ...base,
      ...saved,
      state: { ...base.state, ...saved.state },
      settings: { ...base.settings, ...saved.settings },
    };
  } catch {
    return base;
  }
}

export const store = load();

let timer = 0;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(store)), 250);
}

export const uid = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
