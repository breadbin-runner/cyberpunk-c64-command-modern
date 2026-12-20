'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const base = require('../../weltradio/stations.json');
const packs = require('../../weltradio/packs.json');
const available = packs.flatMap(pack => pack.stations);
const MAX_STATIONS = 64;
const text = (value, limit) =>
  typeof value === 'string' && value.trim().length <= limit && !/[\x00-\x1f\x7f]/.test(value)
    ? value.trim()
    : '';

function validate(row) {
  const name = text(row?.name, 64),
    genre = text(row?.genre, 48);
  const country = text(row?.country, 3).toUpperCase();
  if (!name || !genre || !/^(?:[A-Z]{2}|INT)$/.test(country))
    throw Error('Enter a name, genre and country code (such as DE or INT).');
  let url;
  if (typeof row.url !== 'string' || row.url.length > 2048)
    throw Error('Enter a direct HTTP or HTTPS stream URL.');
  try {
    url = new URL(row.url);
  } catch {
    throw Error('Enter a direct HTTP or HTTPS stream URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048)
    throw Error('Enter a direct HTTP or HTTPS stream URL.');
  const known = [...base, ...available].find(s => s.url === url.href);
  const id =
    row.id ?? known?.id ?? 'user-' + crypto.createHash('sha256').update(url.href).digest('hex').slice(0, 16);
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id)) throw Error('Invalid station ID.');
  return { id, name, genre, country, url: url.href };
}

// Decode an audio sample before accepting a new stream. FFmpeg only opens web
// transports, including for redirects and nested resources in playlists.
function checkAudio(url, ffmpeg) {
  if (!ffmpeg) throw Error('FFmpeg is missing.');
  return new Promise((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      [
        '-nostdin',
        '-v',
        'error',
        '-protocol_whitelist',
        'http,https,tcp,tls,crypto',
        '-rw_timeout',
        '8000000',
        '-i',
        url,
        '-map',
        '0:a:0',
        '-t',
        '0.5',
        '-ac',
        '1',
        '-ar',
        '8000',
        '-f',
        's16le',
        'pipe:1',
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    let size = 0;
    child.stdout.on('data', data => {
      size += data.length;
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
    child.once('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0 && size >= 4000) resolve();
      else reject(Error('No playable audio was received. Check the direct stream URL.'));
    });
  });
}

function createCatalog(file, probe) {
  let rows = [],
    favoriteIds = null;
  try {
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (stored.version !== 1 || !Array.isArray(stored.stations)) throw Error('Invalid station catalog.');
    rows = stored.stations.map(validate);
    favoriteIds = Array.isArray(stored.favorites) ? stored.favorites : null;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const stations = () => [...base, ...rows];
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, stations: rows, favorites: favoriteIds }, null, 2), {
      mode: 0o600,
    });
    fs.renameSync(tmp, file);
  }
  async function add(input) {
    if (!Array.isArray(input) || !input.length || input.length > MAX_STATIONS)
      throw Error('The pack must contain 1 to 64 stations.');
    const candidates = input.map(validate);
    for (const candidate of candidates) {
      const current = stations().find(s => s.id === candidate.id || s.url === candidate.url);
      if (
        !current ||
        (current.id === candidate.id && current.url !== candidate.url && !base.includes(current))
      )
        await probe(candidate.url);
    }
    // Merge against the latest committed list after all asynchronous probes.
    const previous = rows,
      next = [...rows];
    for (const candidate of candidates) {
      if (base.some(s => s.id === candidate.id || s.url === candidate.url)) continue;
      const sameId = next.findIndex(s => s.id === candidate.id),
        sameUrl = next.findIndex(s => s.url === candidate.url);
      if (sameId >= 0 && sameUrl >= 0 && sameId !== sameUrl)
        throw Error('This stream URL already belongs to another station.');
      const index = sameId >= 0 ? sameId : sameUrl;
      if (index < 0) next.push(candidate);
      else next[index] = { ...candidate, id: next[index].id };
    }
    if (base.length + next.length > MAX_STATIONS) throw Error('The C64 catalog is limited to 64 stations.');
    rows = next;
    try {
      save();
    } catch (error) {
      rows = previous;
      throw error;
    }
    return stations();
  }
  function setFavorites(next) {
    const previous = favoriteIds;
    favoriteIds = next;
    try {
      save();
    } catch (error) {
      favoriteIds = previous;
      throw error;
    }
  }
  function migrate(old) {
    if (favoriteIds !== null) return;
    if (!Array.isArray(old)) throw Error('Invalid favorites.');
    setFavorites(
      stations()
        .filter((s, i) => old.includes(s.id) || old.includes(i + 1))
        .map(s => s.id)
    );
  }
  function toggle(id) {
    if (!stations().some(s => s.id === id)) throw Error('Unknown station.');
    const current = favoriteIds || [];
    setFavorites(current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }
  function remove(id) {
    if (typeof id !== 'string' || !id.startsWith('user-'))
      throw Error('Only custom stations can be deleted.');
    const index = rows.findIndex(s => s.id === id);
    if (index < 0) throw Error('Station not found.');
    const previous = rows,
      oldFavorites = favoriteIds;
    rows = rows.filter(s => s.id !== id);
    if (favoriteIds) favoriteIds = favoriteIds.filter(value => value !== id);
    try {
      save();
    } catch (error) {
      rows = previous;
      favoriteIds = oldFavorites;
      throw error;
    }
  }
  return { stations, add, remove, migrate, toggle, favorites: () => favoriteIds || [] };
}

// Native image at $8400. Page descriptors start at $8410, records at $8800.
// C64 conio uses high PETSCII for upper-case letters in mixed-case mode.
function catalogImage(stations, favorites = []) {
  if (!stations.length || stations.length > MAX_STATIONS) throw Error('Ungültige Kataloggröße.');
  const image = Buffer.alloc(1024 + stations.length * 64);
  image.write('CAT1');
  image[4] = stations.length;
  const groups = new Map(),
    fav = [];
  function label(value, offset, limit) {
    const str = value
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    for (let i = 0; i < Math.min(str.length, limit); i++) {
      const code = str.charCodeAt(i);
      image[offset + i] = code >= 65 && code <= 90 ? code + 128 : code >= 32 && code < 127 ? code : 63;
    }
  }
  stations.forEach((s, i) => {
    if (!groups.has(s.country)) groups.set(s.country, []);
    groups.get(s.country).push(i + 1);
    const pos = 1024 + i * 64;
    label(s.name, pos, 17);
    label(s.genre, pos + 18, 16);
    label(s.genreDe || s.genre, pos + 35, 16);
    label(s.country, pos + 52, 3);
    const map = ['US', 'DE', 'FR', 'ES', 'JP'].indexOf(s.country);
    image[pos + 56] = map < 0 ? 255 : map;
    if (favorites.includes(s.id) || favorites.includes(i + 1)) {
      image[pos + 57] = 1;
      fav.push(i + 1);
    }
  });
  const pages = [fav, ...groups.values()];
  for (const group of pages) {
    for (let i = 0; i < group.length; i += 4) {
      const p = 16 + image[5]++ * 8;
      image[p] = group === fav ? 1 : 0;
      image[p + 1] = Math.floor(i / 4) + 1;
      image[p + 2] = Math.ceil(group.length / 4);
      image[p + 3] = Math.min(4, group.length - i);
      image.set(group.slice(i, i + 4), p + 4);
    }
  }
  return image;
}
module.exports = { packs, available, createCatalog, catalogImage, checkAudio, validate };
