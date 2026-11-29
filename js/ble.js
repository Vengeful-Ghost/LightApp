// iLink protocol: 55 AA <len> 08 <cmd> <data...> <checksum>
const uuid = (n) => `0000${n}-0000-1000-8000-00805f9b34fb`;
export const SERVICE = uuid('a032');
const WRITE = uuid('a040');
const READ = uuid('a041');
const NOTIFY = uuid('a042');

export const checksum = (bytes) => (0xff - (bytes.reduce((sum, b) => sum + b, 0) & 0xff)) & 0xff;

// body = [cmdHi, cmdLo, ...data]
export function frame(body) {
  const bytes = [0x55, 0xaa, body.length - 2, ...body];
  return Uint8Array.from([...bytes, checksum(bytes)]);
}

const cmd = (id, ...data) => frame([0x08, id, ...data]);
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

// Command ids come from the official iLink app (SmartBTCommand).
export const commands = {
  power: (on) => cmd(0x05, on ? 1 : 0),
  rgb: ([r, g, b]) => cmd(0x02, byte(r), byte(g), byte(b)),
  brightness: (v) => cmd(0x01, Math.max(1, byte(v))),
  scene: (n) => cmd(0x06, n),
  whiteTone: (v) => cmd(0x07, byte(v)),
  whiteBrightness: (v) => cmd(0x08, Math.max(1, byte(v))),
  whitePreset: (n) => cmd(0x09, n),
  status: () => cmd(0x15, 0x06),
  speakerMode: () => frame([0x01, 0x02, 0x03]),
  volume: (v) => frame([0x04, 0x03, v]),
  eq: (preset) => frame([0x04, 0x05, preset]),
  clock: (d) => frame([0x05, 0x01, d.getHours(), d.getMinutes(), d.getSeconds()]),
  lightOnAt: (h, m) => frame([0x05, 0x14, h, m]),
  lightOffAt: (h, m) => frame([0x05, 0x15, h, m]),
  lightTimer: (on) => frame([0x05, on ? 0x16 : 0x17]),
  timerStatus: () => frame([0x05, 0x23, 0x06]),
};

export const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ').toUpperCase();

export const supportsBluetooth = () => 'bluetooth' in navigator;

export class Lamp extends EventTarget {
  state = 'idle';
  device = null;
  log = [];
  #write = null;
  #read = null;
  #queue = new Map();
  #busy = false;
  #manual = false;
  #closing = false;
  #retries = 0;
  #lastRgb = '';

  get connected() { return this.state === 'connected'; }
  get name() { return this.device?.name || 'Ceiling light'; }

  async connect(showAll = false) {
    if (!this.device || showAll) {
      const options = showAll
        ? { acceptAllDevices: true, optionalServices: [SERVICE] }
        : { filters: [{ services: [SERVICE] }] };
      try {
        this.device = await navigator.bluetooth.requestDevice(options);
      } catch (e) {
        if (e.name === 'NotFoundError') return false; // chooser cancelled
        throw e;
      }
      this.device.ongattserverdisconnected = () => this.#dropped();
    }
    this.#manual = false;
    this.#retries = 0;
    try {
      await this.#open();
    } catch (e) {
      this.#set('idle');
      throw e;
    }
    return true;
  }

  disconnect() {
    this.#manual = true;
    this.#queue.clear();
    this.device?.gatt.disconnect();
    this.#set('idle');
  }

  setPower(on) {
    this.#lastRgb = '';
    this.send('power', commands.power(on));
  }

  setRgb(rgb) {
    const key = rgb.join();
    if (key === this.#lastRgb) return;
    this.#lastRgb = key;
    this.#enqueue('color', commands.rgb(rgb));
  }

  // Only the newest command per key is kept; color, white and scene share the 'color' key.
  send(key, bytes) {
    if (key === 'color') this.#lastRgb = '';
    this.#enqueue(key, bytes);
  }

  sendRaw(bytes) { this.#enqueue(`raw-${performance.now()}`, bytes); }

  // The light answers a query by updating its read characteristic.
  query(bytes) {
    this.#enqueue(`query-${bytes[4]}`, async () => {
      await this.#send(bytes);
      if (this.#read) this.#received(await this.#read.readValue());
    });
  }

  async #open() {
    this.#set(this.#retries ? 'reconnecting' : 'connecting');
    try {
      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(SERVICE);
      this.#write = await service.getCharacteristic(WRITE);
      this.#read = await service.getCharacteristic(READ).catch(() => null);
      const notify = await service.getCharacteristic(NOTIFY).catch(() => null);
      if (notify) {
        notify.oncharacteristicvaluechanged = (e) => this.#received(e.target.value);
        await notify.startNotifications().catch(() => {});
      }
      this.#retries = 0;
      this.#set('connected');
      this.query(commands.status());
    } catch (e) {
      this.#write = null;
      if (this.device.gatt.connected) {
        this.#closing = true;
        this.device.gatt.disconnect();
      }
      throw e.name === 'NotFoundError' ? new Error("That device doesn't look like an iLink light.") : e;
    }
  }

  #dropped() {
    if (this.#closing) {
      this.#closing = false;
      return;
    }
    this.#write = null;
    if (this.#manual || this.#retries >= 3) {
      this.#retries = 0;
      this.#set('idle');
      return;
    }
    this.#retries++;
    this.#set('reconnecting');
    setTimeout(() => this.#open().catch(() => this.#dropped()), 800 * this.#retries);
  }

  #enqueue(key, job) {
    if (!this.connected) return;
    this.#queue.delete(key);
    this.#queue.set(key, job);
    this.#pump();
  }

  async #pump() {
    if (this.#busy) return;
    this.#busy = true;
    while (this.#queue.size && this.connected) {
      const [key, job] = this.#queue.entries().next().value;
      this.#queue.delete(key);
      try {
        await (typeof job === 'function' ? job() : this.#send(job));
      } catch (e) {
        this.#note('err', e.message);
      }
    }
    this.#busy = false;
  }

  async #send(bytes) {
    const c = this.#write;
    if (c.writeValueWithResponse && c.properties.write) await c.writeValueWithResponse(bytes);
    else if (c.writeValueWithoutResponse && c.properties.writeWithoutResponse) await c.writeValueWithoutResponse(bytes);
    else await c.writeValue(bytes);
    this.#note('tx', bytes);
  }

  #received(view) {
    const raw = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    this.#note('rx', raw);
    if (raw.length < 6 || raw[0] !== 0x55 || raw[1] !== 0xaa || raw.length < raw[2] + 6) return;
    const bytes = raw.slice(0, raw[2] + 6);
    if (bytes.slice(2).reduce((s, b) => s + b, 0) & 0xff) return;
    const id = ((bytes[3] << 8) | bytes[4]) & 0x7fff;
    this.dispatchEvent(new CustomEvent('reply', { detail: { id, bytes } }));
  }

  #note(dir, data) {
    this.log.unshift({ dir, text: typeof data === 'string' ? data : hex(data), time: new Date() });
    this.log.length = Math.min(this.log.length, 40);
    this.dispatchEvent(new Event('log'));
  }

  #set(state) {
    if (state === 'connected') this.#lastRgb = '';
    this.state = state;
    this.dispatchEvent(new Event('state'));
  }
}
