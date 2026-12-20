'use strict';
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const namedKeys = new Set([
  'inst_del',
  'return',
  'cursor_left_right',
  'cursor_up_down',
  'f1',
  'f3',
  'f5',
  'f7',
  'left_shift',
  'right_shift',
  'plus',
  'minus',
  'period',
  'colon',
  'at',
  'comma',
  'pound',
  'star',
  'semicolon',
  'clr_home',
  'equals',
  'arrow_up',
  'slash',
  'arrow_left',
  'ctrl',
  'space',
  'commodore',
  'run_stop',
]);
const validInput = key => typeof key === 'string' && (/^[a-z0-9]$/.test(key) || namedKeys.has(key));
const transition = (inputs, change) => ({ kind: 'keyboard', inputs, transition: change });
const heldInputs = sources => new Set([...sources.values()].flat());
const MIN_KEY_HOLD = 35;
const MAX_PENDING = 48;

class LiveKeyboard {
  #session = null;
  #pending = 0;
  #tail = Promise.resolve();
  #unconfirmed = new Map();
  #lastStop = null;

  get active() {
    return Boolean(this.#session || this.#pending);
  }

  #queue(task) {
    this.#pending++;
    const next = this.#tail.then(task).finally(() => {
      this.#pending--;
    });
    this.#tail = next.catch(() => {});
    return next;
  }

  async start(ultimate) {
    if (this.#session) throw Error('Die Live-Tastatur ist bereits aktiv.');
    const session = { ultimate, id: randomUUID(), sources: new Map(), down: new Map(), ready: false };
    this.#session = session;
    try {
      return await this.#queue(async () => {
        if (this.#session !== session) throw Error('Die Live-Tastatur wurde beendet.');
        const previous = this.#unconfirmed.get(ultimate.origin);
        if (previous) await this.#clear(previous, ultimate);
        await ultimate.checkKeyboard();
        if (this.#session !== session) throw Error('Die Live-Tastatur wurde beendet.');
        session.ready = true;
        return session.id;
      });
    } catch (error) {
      if (this.#session === session) this.#session = null;
      throw error;
    }
  }

  input(id, source, keys, stepStation = false) {
    const session = this.#session;
    if (!session?.ready || session.id !== id) return;
    if (
      typeof source !== 'string' ||
      !/^[A-Za-z0-9:_-]{1,48}$/.test(source) ||
      !Array.isArray(keys) ||
      keys.length > 2 ||
      new Set(keys).size !== keys.length ||
      (!keys.every(validInput) && !(keys.length === 1 && keys[0] === 'restore'))
    ) {
      throw Error('Ungültige Eingabe für die C64-Tastatur.');
    }
    if (this.#pending >= MAX_PENDING) {
      return this.stop(id).then(() => {
        throw Error('Die Live-Tastatur wurde wegen einer zu langsamen Verbindung beendet.');
      });
    }
    return this.#queue(async () => {
      if (this.#session !== session) return;
      try {
        // Send just one C64 cursor step while tuning. A slow HTTP release can
        // otherwise trigger KERNAL repeat while the next station buffers.
        const cursor =
          stepStation &&
          ((keys.length === 1 && keys[0] === 'cursor_left_right') ||
            (keys.length === 2 &&
              ['left_shift', 'right_shift'].includes(keys[0]) &&
              keys[1] === 'cursor_left_right'));
        if (keys[0] === 'restore' || (cursor && !session.sources.size)) {
          await session.ultimate.keyboardEvents([transition(keys, 'tap')]);
          return;
        }
        const before = heldInputs(session.sources);
        if (keys.length) {
          if (session.sources.has(source)) return;
          session.sources.set(source, keys);
        } else session.sources.delete(source);
        const after = heldInputs(session.sources);
        const released = [...before].filter(key => !after.has(key));
        const pressed = [...after].filter(key => !before.has(key));
        if (released.length) {
          const until = Math.max(...released.map(key => session.down.get(key) || 0)) + MIN_KEY_HOLD;
          const remaining = until - Date.now();
          if (remaining > 0) await delay(remaining);
          if (this.#session !== session) return;
          await session.ultimate.keyboardEvents([transition(released, 'release')]);
          for (const key of released) session.down.delete(key);
        }
        if (pressed.length) {
          for (const key of pressed) session.down.set(key, Date.now());
          await session.ultimate.keyboardEvents([transition(pressed, 'press')]);
          const started = Date.now();
          for (const key of pressed) session.down.set(key, started);
        }
      } catch (error) {
        if (this.#session === session) this.#session = null;
        await this.#clear(session);
        throw error;
      }
    });
  }

  stop(id) {
    const session = this.#session;
    if (!session || (id !== undefined && id !== session.id)) {
      return this.#lastStop && id === this.#lastStop.id ? this.#lastStop.promise : this.#tail;
    }
    this.#session = null;
    const result = this.#queue(() => this.#clear(session));
    this.#lastStop = { id: session.id, promise: result };
    return result;
  }

  async retry(ultimate) {
    if (this.active || !this.#unconfirmed.has(ultimate.origin)) return;
    const session = this.#unconfirmed.get(ultimate.origin);
    await this.#queue(() => this.#clear(session, ultimate));
  }

  async #clear(session, ultimate = session.ultimate) {
    const inputs = [...session.down.keys()];
    if (!inputs.length) return;
    const events = [];
    for (let index = 0; index < inputs.length; index += 8) {
      events.push(transition(inputs.slice(index, index + 8), 'release'));
    }
    try {
      await ultimate.keyboardEvents(events);
      session.down.clear();
      this.#unconfirmed.delete(ultimate.origin);
    } catch {
      this.#unconfirmed.set(ultimate.origin, session);
      throw Error(
        'Das Loslassen der C64-Tasten konnte nicht bestätigt werden. Command versucht es bei der nächsten Verbindung erneut.'
      );
    }
  }
}

module.exports = { LiveKeyboard };
