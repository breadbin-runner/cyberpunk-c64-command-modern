/* 40-track D64 images.
 *
 * A stock 1541 knows 35 tracks, and the BAM sector has a table for exactly
 * 35. Images with 40 tracks keep the allocation of tracks 36-40 somewhere the
 * standard never defined: SPEED DOS at $C0, DOLPHIN DOS at $AC, 4 bytes per
 * track like the main table. Some images keep it nowhere at all.
 *
 * Before this file existed, the workbench addressed every track with the
 * 35-track formula. For track 36 that formula lands on $90 - the disk name.
 * Deleting a file stored on tracks 36-38 therefore turned "TESTDISK 40T" into
 * garbage and left the real extended BAM untouched.
 *
 * The rule here: find the layout once, write only where the layout says, and
 * refuse rather than guess when the layout cannot be identified. */

const D64_TRACKS_40_SIZES = [196608, 197376];
const D64_EXTENDED_LAYOUTS = [
  {id: 'speeddos', label: 'SPEED DOS', offset: 0xc0},
  {id: 'dolphindos', label: 'DOLPHIN DOS', offset: 0xac},
];
const D64_EXTENDED_SECTORS = 17;

function d64TrackCount(bytes) {
  return bytes && D64_TRACKS_40_SIZES.includes(bytes.length) ? 40 : 35;
}

function d64BamOffset() {
  return sectorOffset('d64', 18, 0);
}

function d64ExtendedEntry(bytes, layout, track) {
  const entryOff = d64BamOffset() + layout.offset + (track - 36) * 4;
  return {
    entryOff,
    count: bytes[entryOff],
    bitmap: bytes[entryOff + 1] | (bytes[entryOff + 2] << 8) | (bytes[entryOff + 3] << 16),
  };
}

function d64CountBits(bitmap) {
  let bits = 0;
  for (let sector = 0; sector < D64_EXTENDED_SECTORS; sector++) if (bitmap & (1 << sector)) bits++;
  return bits;
}

/** Sectors on tracks 36-40 that files actually occupy. A layout that marks one
 *  of them free cannot be the real BAM. */
function d64ExtendedSectorsInUse(bytes) {
  const used = new Set();
  const bamOff = d64BamOffset();
  let track = bytes[bamOff];
  let sector = bytes[bamOff + 1];
  const seenDirectory = new Set();
  while (track === 18 && !seenDirectory.has(sector) && seenDirectory.size < 19) {
    seenDirectory.add(sector);
    const block = sectorOffset('d64', track, sector);
    for (let slot = 0; slot < 8; slot++) {
      const entry = block + slot * 32;
      if ((bytes[entry + 2] & 0x07) === 0) continue; // deleted / empty slot
      let fileTrack = bytes[entry + 3];
      let fileSector = bytes[entry + 4];
      const seen = new Set();
      while (fileTrack >= 1 && fileTrack <= 40 && fileSector < 21 && seen.size < 802) {
        const key = `${fileTrack}:${fileSector}`;
        if (seen.has(key)) break;
        seen.add(key);
        if (fileTrack >= 36) used.add(key);
        const next = sectorOffset('d64', fileTrack, fileSector);
        fileTrack = bytes[next];
        fileSector = bytes[next + 1];
      }
    }
    track = bytes[block];
    sector = bytes[block + 1];
  }
  return used;
}

/* The layout is a property of the image format, not of its current contents:
   freeing a sector keeps a layout consistent, but the check against files in
   use would reject it halfway through a delete. So it is decided once per
   image array, before anything is written. */
const d64LayoutCache = new WeakMap();

function detectD64ExtendedBam(bytes) {
  if (d64TrackCount(bytes) !== 40) return null;
  if (d64LayoutCache.has(bytes)) return d64LayoutCache.get(bytes);
  const inUse = d64ExtendedSectorsInUse(bytes);
  const candidates = D64_EXTENDED_LAYOUTS.filter(layout => {
    let evidence = false;
    for (let track = 36; track <= 40; track++) {
      const {count, bitmap} = d64ExtendedEntry(bytes, layout, track);
      if (count > D64_EXTENDED_SECTORS || bitmap >> D64_EXTENDED_SECTORS || d64CountBits(bitmap) !== count) return false;
      for (let sector = 0; sector < D64_EXTENDED_SECTORS; sector++) {
        if ((bitmap & (1 << sector)) && inUse.has(`${track}:${sector}`)) return false;
      }
      // An all-zero area is consistent too, so only something non-zero counts
      // as evidence for a layout.
      if (count || bitmap) evidence = true;
    }
    return evidence;
  });
  const layout = candidates.length === 1 ? candidates[0] : null;
  d64LayoutCache.set(bytes, layout);
  return layout;
}

/** Where the BAM entry for a track lives, or an error that stops the edit
 *  before anything has changed. */
function d64BamEntryOffset(bytes, track) {
  if (track >= 1 && track <= 35) return d64BamOffset() + 4 + (track - 1) * 4;
  if (track >= 36 && track <= 40 && d64TrackCount(bytes) === 40) {
    const layout = detectD64ExtendedBam(bytes);
    if (layout) return d64BamOffset() + layout.offset + (track - 36) * 4;
    throw new Error(`Track ${track} belongs to an extended BAM format this app cannot identify. Nothing was changed, to protect the image.`);
  }
  throw new Error(`Track ${track} does not exist on this image. Nothing was changed.`);
}

/** Rows 36-40 for the BAM grid. Unknown sectors stay unknown; showing them as
 *  free or used would be a guess dressed up as a reading. */
function d64ExtendedTracks(bytes) {
  if (d64TrackCount(bytes) !== 40) return [];
  const layout = detectD64ExtendedBam(bytes);
  const tracks = [];
  for (let track = 36; track <= 40; track++) {
    const sectors = [];
    const bitmap = layout ? d64ExtendedEntry(bytes, layout, track).bitmap : 0;
    for (let sector = 0; sector < D64_EXTENDED_SECTORS; sector++) {
      sectors.push(!layout ? 'unknown' : bitmap & (1 << sector) ? 'free' : 'used');
    }
    tracks.push({track, sectors});
  }
  return tracks;
}

function d64ExtendedSummary(bytes) {
  if (d64TrackCount(bytes) !== 40) return null;
  const layout = detectD64ExtendedBam(bytes);
  let free = null;
  if (layout) {
    free = 0;
    for (let track = 36; track <= 40; track++) free += d64ExtendedEntry(bytes, layout, track).count;
  }
  return {tracks: 40, layout: layout ? {id: layout.id, label: layout.label} : null, free};
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    d64TrackCount, detectD64ExtendedBam, d64BamEntryOffset, d64ExtendedTracks, d64ExtendedSummary,
    d64ExtendedSectorsInUse, D64_EXTENDED_LAYOUTS,
  };
}
