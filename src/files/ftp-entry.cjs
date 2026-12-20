'use strict';

const MONTHS = new Map(
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((month, index) => [
    month.toLowerCase(),
    index,
  ])
);

// MLSD provides an unambiguous timestamp. LIST dates are useful for ordering
// but omit timezone (and sometimes year), so label them approximate in the UI.
function modifiedTime(file, now = new Date()) {
  if (file?.modifiedAt instanceof Date && Number.isFinite(file.modifiedAt.getTime())) {
    return { modifiedAt: file.modifiedAt.toISOString(), datePrecision: 'exact' };
  }
  const raw = typeof file?.rawModifiedAt === 'string' ? file.rawModifiedAt.trim() : '';
  let year,
    month,
    day,
    hour = 0,
    minute = 0;
  const unix =
    /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{4}|\d{1,2}:\d{2})$/i.exec(raw);
  if (unix) {
    month = MONTHS.get(unix[1].toLowerCase());
    day = Number(unix[2]);
    if (unix[3].includes(':')) {
      year = now.getUTCFullYear();
      [hour, minute] = unix[3].split(':').map(Number);
      const candidate = Date.UTC(year, month, day, hour, minute);
      if (candidate > now.getTime() + 24 * 60 * 60 * 1000) year--;
    } else year = Number(unix[3]);
  } else {
    const dos = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})\s+(\d{1,2}):(\d{2})(AM|PM)$/i.exec(raw);
    if (dos) {
      month = Number(dos[1]) - 1;
      day = Number(dos[2]);
      year = Number(dos[3]);
      if (year < 100) year += year >= 80 ? 1900 : 2000;
      hour = (Number(dos[4]) % 12) + (dos[6].toUpperCase() === 'PM' ? 12 : 0);
      minute = Number(dos[5]);
    }
  }
  if (
    year == null ||
    year < 1980 ||
    year > 2100 ||
    month < 0 ||
    month > 11 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59
  ) {
    return { modifiedAt: null, datePrecision: 'unknown' };
  }
  const date = new Date(Date.UTC(year, month, day, hour, minute));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) {
    return { modifiedAt: null, datePrecision: 'unknown' };
  }
  return { modifiedAt: date.toISOString(), datePrecision: 'approximate' };
}

function entryData(file, now) {
  return {
    name: file.name,
    directory: Boolean(file.isDirectory),
    size: Number.isFinite(file.size) && file.size >= 0 ? file.size : 0,
    ...modifiedTime(file, now),
  };
}

module.exports = { modifiedTime, entryData };
