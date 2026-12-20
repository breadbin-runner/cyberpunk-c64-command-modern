/* Autostart: mount a disk image and immediately start its first program.
 *
 * Mount first, start second. The order matters: run_prg resets the machine and
 * loads by DMA, and with "DMA Load Mimics ID: 8" the started program believes
 * it came from device 8. Multiload titles then find the mounted image and keep
 * loading from it. Starting before mounting leaves them with no disk.
 *
 * No new transport: the mount reuses mountFlipDisk, the start goes through the
 * existing /v1 REST path. */

const AUTOSTART_BASIC_ADDRESS = 0x0801;

/** What a directory entry really holds, judged by its bytes rather than its
 *  name. SID tunes live on disk as ordinary PRG entries, and the name is often
 *  truncated beyond recognition, so the PSID/RSID signature is the only honest
 *  signal. Results are cached per image because the directory renders often. */
const autostartKindCache = new WeakMap();
function entryContentKind(bytes, format, entry, extract = extractFile) {
  if (!(bytes instanceof Uint8Array) || !entry || entry.type !== 'PRG' || !entry.track) return 'unknown';
  let perImage = autostartKindCache.get(bytes);
  if (!perImage) { perImage = new Map(); autostartKindCache.set(bytes, perImage); }
  const key = `${entry.track}:${entry.sector}`;
  if (perImage.has(key)) return perImage.get(key);
  let kind = 'prg';
  try {
    const head = extract(bytes, format, entry.track, entry.sector);
    if (head.length >= 4) {
      const magic = String.fromCharCode(head[0], head[1], head[2], head[3]);
      if (magic === 'PSID' || magic === 'RSID') kind = 'sid';
    }
  } catch { kind = 'unknown'; }
  perImage.set(key, kind);
  return kind;
}

/** Directory order is what the C64 sees, so the first PRG is the usual starter.
 *  Closed entries win; an unclosed ("splat") file is only a fallback. */
/** Directory entries that hold no file: scratched slots and the 0-block DEL
 *  lines demos use as decoration. Those often point at 18/0 - the BAM itself -
 *  so "previewing" one would read the BAM as if it were a file. */
function isPlaceholderEntry(entry) {
  return !entry || entry.type === 'DEL' || !entry.track || entry.sizeBlocks === 0;
}

function firstStartableEntry(diskInfo) {
  const files = diskInfo?.files;
  if (!Array.isArray(files)) return null;
  const usable = files.filter(file => file.type === 'PRG' && !isPlaceholderEntry(file));
  return usable.find(file => file.closed) || usable[0] || null;
}

function programLoadAddress(program) {
  return program.length >= 2 ? program[0] | (program[1] << 8) : null;
}

function formatLoadAddress(address) {
  return address === null ? 'unknown' : `$${address.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** Where the drive should read the image from.
 *
 *  An image opened from the Ultimate already lives there. Mounting that
 *  original by path gives the drive the real file with every track, instead of
 *  an uploaded copy in /Temp — the copy is what broke 40-track titles such as
 *  a demo with its own loader. But only while the bytes are exactly the ones that were loaded:
 *  after an edit in the workbench the file on the device no longer matches the
 *  screen, and mounting it would start the old version. */
function mountItemFor({bytes, format, origin, filename, fileType = diskFileType}) {
  const name = origin && typeof origin.path === 'string' ? origin.path.split('/').pop() : '';
  const fromDevice = Boolean(origin && origin.source === 'ultimate' && origin.path && origin.host
    && origin.bytes === bytes && fileType(name));
  return fromDevice
    ? {item: {id: 'autostart', name, source: 'ultimate', path: origin.path, host: origin.host}, from: 'device'}
    : {item: {id: crypto.randomUUID(), name: filename || name || `autostart.${format}`, hasSourceName: Boolean(filename || name), source: 'local', bytes}, from: 'upload'};
}

async function autostartFromDisk({
  bytes, format, diskInfo, entry = null, drive = 'a', imageOrigin = null, filename = null,
  host, password, signal, onStatus = () => {},
  request = fetchData, mount = mountFlipDisk, extract = extractFile, fileType = diskFileType,
}) {
  if (!(bytes instanceof Uint8Array) || !format) throw new Error('Open a disk image first.');
  const target = entry || firstStartableEntry(diskInfo);
  if (!target) throw new Error('This disk has no startable PRG file.');
  if (target.type !== 'PRG') throw new Error(`${target.name} is a ${target.type} file and cannot be started.`);

  // Read before touching the drive: it decides which runner is right, and a
  // file that cannot be read should fail before a disk is swapped.
  onStatus({phase: 'reading', message: `Reading ${target.name}`});
  const program = extract(bytes, format, target.track, target.sector);
  if (program.length < 3) throw new Error(`${target.name} is empty or could not be read from the image.`);
  const kind = entryContentKind(bytes, format, target, extract);
  const origin = diskSetHost(host);
  const headers = {
    ...(password ? {'X-Password': password} : {}),
    'Content-Type': 'application/octet-stream',
  };

  // A SID is music, not a program. Mounting would swap the user's disk for no
  // reason, and run_prg would hand the tune to BASIC instead of the player.
  if (kind === 'sid') {
    onStatus({phase: 'starting', message: `Playing ${target.name}`});
    await request(`${origin}/v1/runners:sidplay`, {
      method: 'POST', signal,
      headers: {...headers, 'Content-Disposition': 'attachment; filename="autostart.sid"'},
      body: program,
    }, readRestResponse, 120000);
    return {name: target.name, drive: null, kind, size: program.length, address: null, warning: ''};
  }

  // Mount first so anything that loads further finds the disk in the drive.
  const source_ = mountItemFor({bytes, format, origin: imageOrigin, filename, fileType});
  onStatus({phase: 'mounting', message: `Mounting in drive ${drive.toUpperCase()}`});
  const mounted = await mount({item: source_.item, drive, host, password, request, signal});

  onStatus({phase: 'starting', message: `Starting ${target.name}`});
  await request(`${origin}/v1/runners:run_prg`, {
    method: 'POST', signal,
    headers: {...headers, 'Content-Disposition': 'attachment; filename="autostart.prg"'},
    body: program,
  }, readRestResponse, 120000);

  const address = programLoadAddress(program);
  const warnings = [];
  if (mounted?.warning) warnings.push(mounted.warning);
  if (!target.closed) warnings.push(`${target.name} is marked unclosed in the directory and may not run.`);
  if (address !== null && address !== AUTOSTART_BASIC_ADDRESS) {
    warnings.push(`${target.name} loads to ${formatLoadAddress(address)} instead of $0801, so it is machine code rather than BASIC.`);
  }
  return {name: target.name, drive, kind, size: program.length, address, mountedFrom: source_.from, warnings, warning: warnings.join(' ')};
}

/* Test-only surface; the browser build uses the globals above. */
if (typeof module === 'object' && module.exports) {
  module.exports = {autostartFromDisk, firstStartableEntry, programLoadAddress, formatLoadAddress, entryContentKind, mountItemFor, isPlaceholderEntry,
    startViaLoad, screenCodes, petsciiCodes, keyChunks, loadPattern, runCommandFor, screenShowsReady,
    imageKey, rememberedStartMethod, rememberStartMethod};
}

/* ---------------------------------------------------------------------------
 * Starting through LOAD.
 *
 * run_prg resets the machine and pushes the program in by DMA, past the
 * KERNAL. Titles that bring their own fast loader do not
 * survive that: black screen, drive seeking forever. Typing
 * LOAD"*",8,1 and RUN by hand works, so this does exactly that.
 *
 * The characters go into the keyboard buffer at $0277, which holds ten of
 * them, so the command is fed in chunks: write a chunk, wait until the editor
 * has taken it, write the next. The buffer speaks PETSCII, unlike screen
 * memory - "A" is $41 there, not $01.
 *
 * The useful part: while LOAD is running the KERNAL does not read the buffer.
 * RUN can therefore sit in it and waits, and BASIC executes it by itself the
 * moment the load is finished. No guessing when that is.
 * ------------------------------------------------------------------------- */

const C64_KEY_BUFFER = 0x0277;      // KEYD
const C64_KEY_COUNT = 0xc6;         // NDX
const C64_BASIC_START = 0x0801;
const LOAD_MOUNT_SETTLE_MS = 5000;  // mounting itself resets the machine
const LOAD_BOOT_MS = 3500;          // reset until the READY prompt
const C64_KEY_BUFFER_SIZE = 10;
const LOAD_CHUNK_MS = 250;          // fallback when the buffer cannot be read

/** Keyboard buffer codes. Plain PETSCII, which for the characters a command
 *  needs is the same as ASCII. */
function petsciiCodes(text) {
  const codes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) codes[i] = text.charCodeAt(i) & 0xff;
  return codes;
}

/** Ten characters at a time, the size of the buffer. */
function keyChunks(text, size = C64_KEY_BUFFER_SIZE) {
  const chunks = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks;
}

/** PETSCII uppercase to screen codes: $20-$3F unchanged, $40-$5F minus $40. */
function screenCodes(text) {
  const codes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) & 0xff;
    codes[i] = code >= 0x40 && code <= 0x5f ? code - 0x40 : code;
  }
  return codes;
}

/** What to put between the quotes. "*" means the first directory entry,
 * not the first startable PRG. Decorative 0-block entries can precede the
 * loader, so name that loader explicitly in this case. */
function loadPattern(entry, diskInfo) {
  const raw = entry?.name ?? '';
  if (!raw || raw.startsWith(' ')) return '*';
  if (entry === diskInfo?.files?.[0] && !isPlaceholderEntry(entry)) return '*';
  return raw.endsWith(' ') ? `${raw.trimEnd()}*` : raw;
}

/** RUN only makes sense for BASIC. Anything else gets a SYS to its load
 *  address, which is the usual entry point but remains a guess. */
function runCommandFor(address) {
  return address === C64_BASIC_START || address === null ? 'RUN' : `SYS ${address}`;
}

function createC64Typist({request, origin, password, signal}) {
  const headers = extra => ({...(password ? {'X-Password': password} : {}), ...extra});
  const writeMemory = (address, data) => request(
    `${origin}/v1/machine:writemem?address=${address.toString(16).padStart(4, '0')}`,
    {method: 'POST', signal, headers: headers({'Content-Type': 'application/octet-stream'}), body: data},
    readRestResponse, 30000);

  return {
    reset: () => request(`${origin}/v1/machine:reset`, {method: 'PUT', signal, headers: headers()}, readRestResponse, 30000),
    /** Reads the screen, so waiting can end when the machine is actually ready
     *  instead of after a guessed delay. Not every firmware offers this; the
     *  caller treats a failure as "unknown" and falls back to waiting. */
    readScreen: async () => {
      const bytes = await request(`${origin}/v1/machine:readmem?address=0400&length=1000`,
        {method: 'GET', signal, headers: headers()},
        async response => new Uint8Array(await response.arrayBuffer()), 15000);
      return bytes instanceof Uint8Array && bytes.length ? bytes : null;
    },
    /** How many characters are still waiting in the buffer. */
    pending: async () => {
      const bytes = await request(`${origin}/v1/machine:readmem?address=00c6&length=1`,
        {method: 'GET', signal, headers: headers()},
        async response => new Uint8Array(await response.arrayBuffer()), 15000);
      return bytes instanceof Uint8Array && bytes.length ? bytes[0] : null;
    },
    /** Puts up to ten characters into the keyboard buffer. */
    press: async text => {
      await writeMemory(C64_KEY_BUFFER, petsciiCodes(text));
      await writeMemory(C64_KEY_COUNT, new Uint8Array([text.length]));
    },
  };
}

/** True when the screen shows the BASIC prompt. */
function screenShowsReady(screen) {
  if (!screen) return false;
  const ready = screenCodes('READY.');
  outer: for (let i = 0; i + ready.length <= screen.length; i++) {
    for (let j = 0; j < ready.length; j++) if (screen[i + j] !== ready[j]) continue outer;
    return true;
  }
  return false;
}

async function startViaLoad({
  bytes, format, diskInfo, entry = null, drive = 'a', imageOrigin = null, filename = null,
  host, password, signal, onStatus = () => {},
  request = fetchData, mount = mountFlipDisk, extract = extractFile, fileType = diskFileType,
  sleep = (ms, abort) => new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    abort?.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('cancelled'), {name: 'AbortError'})); }, {once: true});
  }),
  timings = {}, wildcard = false, runAfterLoad = true,
}) {
  if (!(bytes instanceof Uint8Array) || !format) throw new Error('Open a disk image first.');
  const target = entry || firstStartableEntry(diskInfo);
  if (!target && !wildcard) throw new Error('This disk has no startable PRG file.');
  if (!wildcard && target.type !== 'PRG') throw new Error(`${target.name} is a ${target.type} file and cannot be started.`);

  const source = mountItemFor({bytes, format, origin: imageOrigin, filename, fileType});
  onStatus({phase: 'mounting', progress: 0.1, message: `Mounting in drive ${drive.toUpperCase()}`});
  const mounted = await mount({item: source.item, drive, host, password, request, signal});

  const reportedDevice=Number(mounted?.drive?.bus_id);
  const device=Number.isInteger(reportedDevice)&&reportedDevice>=8&&reportedDevice<=30?reportedDevice:8;
  const origin = diskSetHost(host);
  const typist = createC64Typist({request, origin, password, signal});

  // Mounting resets the machine on its own, and the drive needs a moment to
  // pick the image up. Resetting into that would land in the middle of it.
  const settleMs = timings.mountSettleMs ?? LOAD_MOUNT_SETTLE_MS;
  for (let waited = 0; waited < settleMs; waited += 500) {
    await sleep(500, signal);
    onStatus({phase: 'settling', progress: 0.1 + 0.15 * (waited / settleMs),
      message: 'Waiting for the drive to take the disk'});
  }

  onStatus({phase: 'resetting', progress: 0.25, message: 'Resetting the C64'});
  await typist.reset();

  // Wait for the prompt, and stop waiting early when the screen proves it is
  // there. If the firmware cannot read memory, the full delay is used.
  const bootMs = timings.bootMs ?? LOAD_BOOT_MS;
  let screenReadable = true;
  let bufferReadable = true;
  for (let waited = 0; waited < bootMs; waited += 500) {
    await sleep(500, signal);
    onStatus({phase: 'waiting', progress: 0.25 + 0.2 * (waited / bootMs), message: 'Waiting for the BASIC prompt'});
    if (!screenReadable) continue;
    try {
      if (screenShowsReady(await typist.readScreen())) break;
    } catch { screenReadable = false; }
  }

  const pattern = wildcard ? '*' : loadPattern(target, diskInfo);
  const program = wildcard ? new Uint8Array() : extract(bytes, format, target.track, target.sector);
  const name = wildcard ? (diskInfo?.diskName || 'Disk') : target.name;
  const command = wildcard ? (runAfterLoad ? 'RUN' : '') : runCommandFor(programLoadAddress(program));
  const line = `LOAD"${pattern}",${device},1\r${command ? command+'\r' : ''}`;

  // Both commands are fed in one go. The trailing RUN simply waits in the
  // buffer while LOAD runs, and BASIC picks it up when the load is done.
  onStatus({phase: 'typing', progress: 0.5, message: `Typing LOAD"${pattern}",${device},1 and ${command}`});
  const chunks = keyChunks(line);
  for (let index = 0; index < chunks.length; index++) {
    if (index > 0) {
      // Wait for the editor to empty the buffer before refilling it.
      let drained = false;
      for (let waited = 0; waited < 4000 && !drained; waited += 100) {
        await sleep(100, signal);
        if (!bufferReadable) { drained = waited >= (timings.chunkMs ?? LOAD_CHUNK_MS); continue; }
        try { drained = (await typist.pending()) === 0; } catch { bufferReadable = false; }
      }
    }
    await typist.press(chunks[index]);
    onStatus({phase: 'typing', progress: 0.5 + 0.4 * ((index + 1) / chunks.length),
      message: `Typing LOAD"${pattern}",${device},1 and ${command}`});
  }

  const warnings = [];
  if (mounted?.warning) warnings.push(mounted.warning);
  if (!wildcard && command !== 'RUN') warnings.push(`${target.name} is machine code, so ${command} was used. If nothing happens, the program needs a different entry point.`);
  if (!screenReadable || !bufferReadable) warnings.push('This firmware cannot read C64 memory, so the waiting times were estimated.');
  onStatus({phase: 'done', progress: 1, message: `${name} started through LOAD`});
  return {name, drive, kind: 'load', size: program.length, address: programLoadAddress(program),
    mountedFrom: source.from, command, pattern, warnings, warning: warnings.join(' ')};
}

/* ---------------------------------------------------------------------------
 * Remembering what worked.
 *
 * No heuristic can tell reliably whether a disk brings its own loader - the
 * loader usually sits inside packed code. So the app does not guess twice:
 * whichever way started a disk successfully becomes that disk's way next time.
 * ------------------------------------------------------------------------- */

const START_METHOD_KEY = 'c64-start-methods';
const START_METHODS = ['dma', 'load'];

/** Identifies the disk, not the file path: the same image started from the SD
 *  and from the Mac should share what was learned about it. */
function imageKey(diskInfo, bytes) {
  if (!diskInfo || !(bytes instanceof Uint8Array)) return null;
  return `${diskInfo.diskName || ''}|${diskInfo.diskId || ''}|${bytes.length}`;
}

function readStartMethods(storage = typeof appLocalStorage === 'object' ? appLocalStorage : null) {
  try {
    const stored = JSON.parse(storage?.getItem(START_METHOD_KEY) || '{}');
    return stored && typeof stored === 'object' ? stored : {};
  } catch { return {}; }
}

function rememberedStartMethod(key, storage) {
  const method = key ? readStartMethods(storage)[key] : null;
  return START_METHODS.includes(method) ? method : null;
}

function rememberStartMethod(key, method, storage = typeof appLocalStorage === 'object' ? appLocalStorage : null) {
  if (!key || !START_METHODS.includes(method) || !storage) return;
  const stored = readStartMethods(storage);
  if (stored[key] === method) return;
  stored[key] = method;
  // Keep the list from growing without bound; the newest entries are the ones
  // worth keeping.
  const keys = Object.keys(stored);
  if (keys.length > 200) delete stored[keys[0]];
  try { storage.setItem(START_METHOD_KEY, JSON.stringify(stored)); } catch { /* full or blocked: not worth failing a start over */ }
}
