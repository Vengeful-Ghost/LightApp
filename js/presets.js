import { fromHex, hsvToRgb } from './color.js';

// Effects stored in the light itself (command 08 06, numbered 1-12 in this order). Colors are only card art.
export const LAMP_SCENES = [
  { name: 'Rainbow', colors: ['#ff1a1a', '#ffe600', '#22e05a', '#00d5ff', '#b026ff'] },
  { name: 'Flowing', colors: ['#ff2bb0', '#1e6bff', '#00e0b0'] },
  { name: 'Heartbeat', colors: ['#3a0008', '#ff1030', '#3a0008'] },
  { name: 'Red', colors: ['#2a0000', '#ff1a1a', '#2a0000'] },
  { name: 'Green', colors: ['#002a0a', '#22e05a', '#002a0a'] },
  { name: 'Blue', colors: ['#00082a', '#1e6bff', '#00082a'] },
  { name: 'Alarm', colors: ['#ff1a1a', '#200000', '#ff1a1a'] },
  { name: 'Flash', colors: ['#ff1a1a', '#22e05a', '#1e6bff', '#ffffff'] },
  { name: 'Breathing', colors: ['#000000', '#b026ff', '#000000'] },
  { name: 'Feel Green', colors: ['#0b3d1a', '#22e05a', '#9dff00'] },
  { name: 'Sunset', colors: ['#ff6b2a', '#ff2e63', '#7c3aed'] },
  { name: 'Music', colors: ['#b026ff', '#00d5ff', '#ffe600'] },
];

const step = (hex, fade, hold) => ({ color: fromHex(hex), fade, hold });

export const PRESETS = [
  {
    id: 'preset-rainbow', name: 'Rainbow', loop: true,
    steps: Array.from({ length: 12 }, (_, i) => ({ color: hsvToRgb(i * 30, 1, 1), fade: 700, hold: 0 })),
  },
  {
    id: 'preset-heartbeat', name: 'Heartbeat', loop: true,
    steps: [step('#ff1030', 90, 70), step('#3a0008', 160, 60), step('#ff1030', 90, 70), step('#1a0004', 450, 550)],
  },
  {
    id: 'preset-breathe', name: 'Breathe', loop: true,
    steps: [step('#3b6cff', 2200, 300), step('#060b1f', 2200, 500)],
  },
  {
    id: 'preset-candle', name: 'Candle', loop: true,
    steps: [step('#ff7a1a', 120, 80), step('#ff9a3c', 90, 140), step('#e0600f', 150, 60), step('#ff8a2a', 80, 200), step('#c8500a', 200, 90), step('#ff9030', 100, 120)],
  },
  {
    id: 'preset-ocean', name: 'Ocean', loop: true,
    steps: [step('#0369a1', 2500, 500), step('#06b6d4', 2500, 300), step('#1e3a8a', 3000, 600), step('#0ea5e9', 2000, 400)],
  },
  {
    id: 'preset-sunset', name: 'Sunset', loop: true,
    steps: [step('#ff6b2a', 3000, 1000), step('#ff2e63', 3000, 800), step('#7c3aed', 3500, 1000), step('#ff9f1c', 3000, 800)],
  },
  {
    id: 'preset-aurora', name: 'Aurora', loop: true,
    steps: [step('#22c55e', 2500, 400), step('#14b8a6', 2500, 300), step('#8b5cf6', 3000, 500), step('#10b981', 2500, 300)],
  },
  {
    id: 'preset-party', name: 'Party', loop: true,
    steps: [step('#ff0040', 0, 450), step('#00e5ff', 0, 450), step('#ffd000', 0, 450), step('#7c3aed', 0, 450), step('#00ff6a', 0, 450), step('#ff6a00', 0, 450)],
  },
  {
    id: 'preset-police', name: 'Police', loop: true,
    steps: [step('#ff0000', 0, 350), step('#000000', 0, 120), step('#0033ff', 0, 350), step('#000000', 0, 120)],
  },
  {
    id: 'preset-sunrise', name: 'Sunrise wake-up', loop: false,
    steps: [step('#000000', 0, 1000), step('#3b0a00', 120000, 0), step('#c2410c', 240000, 0), step('#ffb36b', 300000, 0), step('#ffe2b8', 240000, 0)],
  },
];
