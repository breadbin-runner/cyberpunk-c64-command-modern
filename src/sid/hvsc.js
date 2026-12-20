/* The High Voltage SID Collection, searchable.
 *
 * HVSC has no public search API, and hammering somebody else's server for
 * every keystroke would be rude and fragile. Everything here therefore works
 * from the collection itself: its folder layout carries the composer, and each
 * .sid file carries title, author and year in its header. The index is built
 * once from a file listing and kept locally, so searching never touches the
 * network.
 *
 * Nothing in this file talks to a device or the file system. It takes bytes
 * and path strings and returns data, which is what makes it testable. */

const HVSC_COLLECTIONS = ['MUSICIANS', 'GAMES', 'DEMOS', 'COMPUTE!'];
const HVSC_INDEX_VERSION = 1;
const HVSC_SCENES = ['arcade', 'space', 'cyberpunk', 'dungeon', 'high-score', 'custom'];
const HVSC_SCENES_FORMAT = 'cyberpunk-c64-command-sid-scenes';
function validateHvscCustomScene(raw) {
  if(!raw||typeof raw.name!=='string')return null;
  const name=raw.name.trim().replace(/\s+/g,' ');
  if(!name||Array.from(name).length>24||/[\u0000-\u001f\u007f]/.test(name))return null;
  return {name};
}

/** Strips the wrapper folders different copies use ("C64Music", "HVSC") and
 *  returns the path relative to the collection root. */
function hvscRelativePath(path) {
  const parts = String(path || '').replace(/\\/g, '/').split('/').filter(Boolean);
  const own = parts.findIndex(part => part.toLowerCase() === 'own-sids');
  if (own >= 0) return ['OWN', ...parts.slice(own + 1)].join('/');
  const start = parts.findIndex(part => HVSC_COLLECTIONS.includes(part.toUpperCase()));
  return start < 0 ? parts.join('/') : parts.slice(start).join('/');
}

/** HVSC writes a composer folder as Surname_Firstname, and a handle as a
 *  single word. "Hubbard_Rob" is shown the way the collection itself writes
 *  it, "Hubbard, Rob", rather than guessed into a first-name-last-name order
 *  that would turn the handle "Jeroen_Tel" into nonsense. */
function hvscGroupName(folder) {
  const parts = String(folder || '').split('_').filter(Boolean);
  if (parts.length < 2) return parts.join(' ');
  return `${parts[0]}, ${parts.slice(1).join(' ')}`;
}

function hvscTitleFromFile(file) {
  return String(file || '').replace(/\.sid$/i, '').replace(/_/g, ' ');
}

/** What a path alone can tell: collection, group (composer, game or demo) and
 *  a fallback title. The header, when read, wins over this. */
function parseHvscPath(path) {
  const relative = hvscRelativePath(path);
  const parts = relative.split('/').filter(Boolean);
  if (!parts.length || !/\.sid$/i.test(parts[parts.length - 1])) return null;
  const file = parts[parts.length - 1];
  const collection = HVSC_COLLECTIONS.includes((parts[0] || '').toUpperCase()) ? parts[0].toUpperCase() : '';
  // MUSICIANS/H/Hubbard_Rob/Commando.sid - the single letter is only a shelf.
  const folders = parts.slice(collection ? 1 : 0, -1).filter(part => part.length > 1);
  return {
    path: String(path),
    relative,
    collection,
    group: hvscGroupName(folders[folders.length - 1] || ''),
    folders,
    title: hvscTitleFromFile(file),
  };
}

/* --------------------------------------------------------- the SID header -- */

const HVSC_SID_TEXT_FIELDS = [['name', 0x16], ['author', 0x36], ['released', 0x56]];

function hvscSidText(bytes, offset) {
  let text = '';
  for (let i = offset; i < offset + 32 && i < bytes.length; i++) {
    const code = bytes[i];
    if (!code) break;
    text += String.fromCharCode(code);
  }
  return text.trim();
}

const hvscWord = (bytes, offset) => (bytes[offset] << 8) | bytes[offset + 1];

/** PSID and RSID share this header. Returns null for anything else rather
 *  than inventing values.
 *
 *  The name carries the hvsc prefix on purpose: the app has a SID parser of
 *  its own for the disk preview, and in one shared script scope the later
 *  function declaration silently replaces the earlier one. */
function parseHvscSidHeader(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 0x76) return null;
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== 'PSID' && magic !== 'RSID') return null;
  const version = hvscWord(bytes, 4);
  const header = {
    magic, version,
    dataOffset: hvscWord(bytes, 6),
    loadAddress: hvscWord(bytes, 8),
    initAddress: hvscWord(bytes, 10),
    playAddress: hvscWord(bytes, 12),
    songs: Math.max(1, hvscWord(bytes, 14)),
    startSong: Math.max(1, hvscWord(bytes, 16)),
  };
  for (const [field, offset] of HVSC_SID_TEXT_FIELDS) header[field] = hvscSidText(bytes, offset);
  if (version >= 2 && bytes.length >= 0x7c) {
    const flags = hvscWord(bytes, 0x76);
    header.clock = ['unknown', 'PAL', 'NTSC', 'PAL and NTSC'][(flags >> 2) & 3];
    header.model = ['unknown', 'MOS 6581', 'MOS 8580', '6581 and 8580'][(flags >> 4) & 3];
  }
  return header;
}

/* -------------------------------------------------------------- the index -- */

function hvscNormalize(text) {
  return String(text || '').toLowerCase().replace(/[_\-.]+/g, ' ').replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
}

/** Builds index entries from a plain file listing. Header data is optional:
 *  reading 118 bytes of fifty thousand files over FTP would take far longer
 *  than anyone wants to wait, so the path carries the index and headers are
 *  read for the handful of entries actually shown. */
function buildHvscIndex(files, {root = '', builtAt = Date.now()} = {}) {
  const items = [];
  for (const file of files || []) {
    const path = typeof file === 'string' ? file : file?.path;
    const parsed = parseHvscPath(path);
    if (!parsed) continue;
    items.push({
      p: parsed.path,
      t: parsed.title,
      g: parsed.group,
      c: parsed.collection,
      s: typeof file === 'object' && Number.isFinite(file?.size) ? file.size : 0,
      k: hvscNormalize(`${parsed.title} ${parsed.group} ${parsed.folders.join(' ')}`),
    });
  }
  return {version: HVSC_INDEX_VERSION, root, builtAt, count: items.length, items};
}

function isHvscIndex(index) {
  return Boolean(index && index.version === HVSC_INDEX_VERSION && Array.isArray(index.items));
}

/** Every word of the query has to appear somewhere, so "hubbard commando"
 *  narrows instead of widening. Ranking prefers a title hit over a composer
 *  hit, and a whole word over a fragment. */
function searchHvsc(index, query, {limit = 50} = {}) {
  if (!isHvscIndex(index)) return [];
  const terms = hvscNormalize(query).split(' ').filter(Boolean);
  if (!terms.length) return [];
  const results = [];
  for (const item of index.items) {
    const title = hvscNormalize(item.t);
    const group = hvscNormalize(item.g);
    let score = 0;
    let matchedAll = true;
    for (const term of terms) {
      if (!item.k.includes(term)) { matchedAll = false; break; }
      if (title === term) score += 8;
      else if (title.startsWith(term)) score += 5;
      else if (new RegExp(`\\b${term}`).test(title)) score += 4;
      else if (title.includes(term)) score += 2;
      if (group.includes(term)) score += 3;
    }
    if (!matchedAll) continue;
    // Shorter titles rank first when scores tie: "Commando" over
    // "Commando (Remix)".
    results.push({item, score: score * 1000 - title.length});
  }
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit).map(result => ({
    path: result.item.p, title: result.item.t, group: result.item.g,
    collection: result.item.c, size: result.item.s,
  }));
}

/** Composer navigation uses the complete index; the renderer only renders a
 * small page of the returned titles. A rated tune beyond page one must still
 * be able to rise to the top. */
function hvscComposerGroups(index, letter = '') {
  if (!isHvscIndex(index)) return [];
  const counts = new Map();
  for (const item of index.items) {
    if (item.c !== 'MUSICIANS' || !item.g) continue;
    const first = (item.g[0] || '').toUpperCase();
    const shelf = /^[A-Z]$/.test(first) ? first : '#';
    if (letter && shelf !== letter) continue;
    counts.set(item.g, (counts.get(item.g) || 0) + 1);
  }
  return [...counts].sort((a,b)=>a[0].localeCompare(b[0])).map(([name,count])=>({name,count}));
}

function browseHvsc(index, {collection = '', letter = '', composer = '', ratings = {}} = {}) {
  if (!isHvscIndex(index)) return [];
  const found=[];
  for (const item of index.items) {
    if (collection && item.c !== collection) continue;
    if (letter || composer) {
      if (item.c !== 'MUSICIANS') continue;
      const first=(item.g?.[0] || '').toUpperCase();
      const shelf=/^[A-Z]$/.test(first) ? first : '#';
      if (letter && shelf !== letter) continue;
      if (composer && item.g !== composer) continue;
    }
    found.push({path:item.p,title:item.t,group:item.g,collection:item.c,size:item.s});
  }
  return sortByHvscRating(found,ratings);
}

/* --------------------------------------------------------------- access -- */

/** Splits a path and resolves "." and ".." itself, so the check works the
 *  same in the main process and in the browser bundle. */
function hvscSegments(path) {
  const parts = String(path || '').replace(/\\/g, '/').split('/');
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out;
}

/** True when file really sits under root. Without this a tampered index could
 *  name any file on the disk and the app would read it. */
function hvscPathAllowed(root, file) {
  const base = hvscSegments(root);
  const target = hvscSegments(file);
  if (!base.length || target.length <= base.length) return false;
  return base.every((part, index) => target[index] === part);
}

/** The folder a stored index was built from. The main process forgets its
 *  chosen folder when the app quits, so after a restart the index - written by
 *  the app itself, into its own profile folder - is what tells it again which
 *  folder is the one allowed to be read. */
function hvscRootFromIndex(index) {
  return isHvscIndex(index) && typeof index.root === 'string' ? index.root : '';
}

/** Error text for people: the layers between the window and the main process
 *  add their own wrapping ("Error invoking remote method ..."), and only the
 *  last part of it says anything a reader can act on. */
function hvscReason(failure) {
  const message = String(failure?.message || failure || '').trim();
  const parts = message.split(/Error:\s*/);
  return (parts[parts.length - 1] || message).trim();
}

/* ------------------------------------------------------------- ratings -- */

const HVSC_MAX_STARS = 5;

/** Ratings are kept under the path inside the collection, not the absolute
 *  one: moving the folder or re-reading it must not lose them. */
function hvscRatingKey(path) {
  return hvscRelativePath(path);
}

/** A tune has one scene. Older exports may contain several; the first is the
 * artwork the app previously displayed, so keep that one when importing. */
function validateHvscScenes(raw) {
  const source = raw?.format === HVSC_SCENES_FORMAT && [1,2].includes(raw?.version) ? raw.scenes : raw;
  const clean = {};
  if (!source || typeof source !== 'object' || Array.isArray(source)) return clean;
  for (const [key, value] of Object.entries(source).slice(0, 20000)) {
    const path = key.replace(/\\/g, '/');
    if (!path || path.length > 1024 || path.startsWith('/') || path.split('/').includes('..') || !/\.sid$/i.test(path) || !Array.isArray(value)) continue;
    const first = value.find(tag => HVSC_SCENES.includes(tag));
    if (first) clean[path] = [first];
  }
  return clean;
}

function hvscSceneKey(path) { return hvscRelativePath(path).replace(/\\/g, '/'); }
function hvscSceneTags(scenes, path) { return scenes?.[hvscSceneKey(path)] || []; }

/** Anything stored on disk is treated as suspect: only whole stars from one
 *  to five survive, everything else is dropped. */
function validateHvscRatings(raw) {
  const clean = {};
  if (!raw || typeof raw !== 'object') return clean;
  for (const [key, value] of Object.entries(raw)) {
    const stars = Math.round(Number(value));
    if (typeof key === 'string' && key && Number.isFinite(stars) && stars >= 1 && stars <= HVSC_MAX_STARS) {
      clean[key] = stars;
    }
  }
  return clean;
}

/** Returns a new map rather than changing the old one. Clicking the star a
 *  tune already has removes the rating - that is how the star is cleared. */
function setHvscRating(ratings, path, stars) {
  const key = hvscRatingKey(path);
  const next = {...validateHvscRatings(ratings)};
  const wanted = Math.round(Number(stars));
  if (!key) return next;
  if (!Number.isFinite(wanted) || wanted < 1 || wanted > HVSC_MAX_STARS || next[key] === wanted) delete next[key];
  else next[key] = wanted;
  return next;
}

function hvscRating(ratings, path) {
  return validateHvscRatings(ratings)[hvscRatingKey(path)] || 0;
}

/** Rated first, best first, and the existing order kept inside a group. */
function sortByHvscRating(results, ratings) {
  const safeRatings=validateHvscRatings(ratings);
  return [...(results || [])]
    .map((item, index) => ({item, index, stars:safeRatings[hvscRatingKey(item.path)] || 0}))
    .sort((a, b) => b.stars - a.stars || a.index - b.index)
    .map(entry => entry.item);
}

/** Rough size of a stored index, so the app can say what it is about to
 *  write into the profile folder. */
function hvscIndexBytes(index) {
  return isHvscIndex(index) ? JSON.stringify(index).length : 0;
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    HVSC_COLLECTIONS, HVSC_INDEX_VERSION,
    hvscRelativePath, hvscGroupName, parseHvscPath, parseHvscSidHeader,
    hvscNormalize, buildHvscIndex, isHvscIndex, searchHvsc, hvscComposerGroups, browseHvsc, hvscIndexBytes,
    HVSC_MAX_STARS, hvscRatingKey, validateHvscRatings, setHvscRating, hvscRating, sortByHvscRating,
    HVSC_SCENES, HVSC_SCENES_FORMAT, validateHvscScenes, validateHvscCustomScene, hvscSceneKey, hvscSceneTags,
    hvscSegments, hvscPathAllowed, hvscRootFromIndex, hvscReason,
  };
}
