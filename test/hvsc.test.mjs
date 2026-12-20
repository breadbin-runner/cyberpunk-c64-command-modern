import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {hvscRelativePath, hvscGroupName, parseHvscPath, parseHvscSidHeader,
  hvscNormalize, buildHvscIndex, isHvscIndex, searchHvsc, hvscComposerGroups, browseHvsc, hvscIndexBytes} = require('../src/sid/hvsc.js');

const PATHS = [
  '/SD/C64Music/MUSICIANS/H/Hubbard_Rob/Commando.sid',
  '/SD/C64Music/MUSICIANS/H/Hubbard_Rob/Commando_Remix.sid',
  '/SD/C64Music/MUSICIANS/H/Hubbard_Rob/Monty_on_the_Run.sid',
  '/SD/C64Music/MUSICIANS/T/Tel_Jeroen/Cybernoid_II.sid',
  '/SD/C64Music/MUSICIANS/D/Drax/Bionic_Granny.sid',
  '/SD/C64Music/GAMES/A/Arkanoid.sid',
  '/SD/C64Music/DEMOS/T/Testgroup/Test_Tune.sid',
  '/SD/C64Music/DOCUMENTS/Songlengths.md5',
];

test('the wrapper folders of different copies are stripped', () => {
  assert.equal(hvscRelativePath('/SD/C64Music/MUSICIANS/H/Hubbard_Rob/Commando.sid'),
    'MUSICIANS/H/Hubbard_Rob/Commando.sid');
  assert.equal(hvscRelativePath('/Usb0/HVSC/GAMES/A/Arkanoid.sid'), 'GAMES/A/Arkanoid.sid');
  assert.equal(hvscRelativePath('MUSICIANS/D/Drax/X.sid'), 'MUSICIANS/D/Drax/X.sid');
});

test('a composer folder is shown the way HVSC writes it', () => {
  assert.equal(hvscGroupName('Hubbard_Rob'), 'Hubbard, Rob');
  // A handle must not be reordered into a name.
  assert.equal(hvscGroupName('Drax'), 'Drax');
  assert.equal(hvscGroupName('Van_Santen_Edwin'), 'Van, Santen Edwin');
});

test('the path yields collection, group and title', () => {
  const parsed = parseHvscPath(PATHS[0]);
  assert.equal(parsed.collection, 'MUSICIANS');
  assert.equal(parsed.group, 'Hubbard, Rob');
  assert.equal(parsed.title, 'Commando');
  // The single letter is a shelf, not a folder worth showing.
  assert.ok(!parsed.folders.includes('H'));
  assert.equal(parseHvscPath(PATHS[6]).group, 'Testgroup');
  assert.equal(parseHvscPath(PATHS[5]).collection, 'GAMES');
});

test('anything that is not a tune is ignored', () => {
  assert.equal(parseHvscPath(PATHS[7]), null, 'Songlengths.md5 is not a tune');
  assert.equal(parseHvscPath('/SD/C64Music/MUSICIANS/H/Hubbard_Rob/'), null);
  assert.equal(parseHvscPath(''), null);
  assert.equal(parseHvscPath(null), null);
});

/* --------------------------------------------------------------- header -- */

function sidFile({magic = 'PSID', version = 2, songs = 3, startSong = 1,
  name = 'Commando', author = 'Rob Hubbard', released = '1985 Elite', flags = 0x14} = {}) {
  const bytes = new Uint8Array(0x7c);
  for (let i = 0; i < 4; i++) bytes[i] = magic.charCodeAt(i);
  const setWord = (offset, value) => { bytes[offset] = value >> 8; bytes[offset + 1] = value & 0xff; };
  setWord(4, version); setWord(6, 0x7c); setWord(8, 0x1000); setWord(10, 0x1000); setWord(12, 0x1003);
  setWord(14, songs); setWord(16, startSong); setWord(0x76, flags);
  const setText = (offset, text) => { for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i); };
  setText(0x16, name); setText(0x36, author); setText(0x56, released);
  return bytes;
}

test('the header gives title, author, year and subtunes', () => {
  const header = parseHvscSidHeader(sidFile());
  assert.equal(header.magic, 'PSID');
  assert.equal(header.name, 'Commando');
  assert.equal(header.author, 'Rob Hubbard');
  assert.equal(header.released, '1985 Elite');
  assert.equal(header.songs, 3);
  assert.equal(header.startSong, 1);
});

test('chip and clock come out of the flags', () => {
  assert.equal(parseHvscSidHeader(sidFile({flags: 0x14})).model, 'MOS 6581');
  assert.equal(parseHvscSidHeader(sidFile({flags: 0x24})).model, 'MOS 8580');
  assert.equal(parseHvscSidHeader(sidFile({flags: 0x14})).clock, 'PAL');
  assert.equal(parseHvscSidHeader(sidFile({flags: 0x18})).clock, 'NTSC');
});

test('a version 1 header has no flags and claims none', () => {
  const header = parseHvscSidHeader(sidFile({version: 1}));
  assert.equal(header.version, 1);
  assert.equal(header.model, undefined, 'better absent than guessed');
});

test('anything that is not a SID file is refused', () => {
  assert.equal(parseHvscSidHeader(new Uint8Array([1, 8, 11])), null);
  assert.equal(parseHvscSidHeader(new Uint8Array(0x7c)), null, 'no magic');
  assert.equal(parseHvscSidHeader(null), null);
  assert.equal(parseHvscSidHeader(sidFile().slice(0, 40)), null, 'truncated');
});

test('RSID is recognised as well', () => {
  assert.equal(parseHvscSidHeader(sidFile({magic: 'RSID'})).magic, 'RSID');
});

/* ---------------------------------------------------------------- index -- */

const index = buildHvscIndex(PATHS.map(path => ({path, size: 4096})), {root: '/SD/C64Music'});

test('the index holds every tune and nothing else', () => {
  assert.equal(index.count, 7, 'the documents file does not belong in it');
  assert.ok(isHvscIndex(index));
  assert.ok(!isHvscIndex({items: []}), 'a version mismatch must not pass');
});

test('searching narrows with every word', () => {
  assert.equal(searchHvsc(index, 'commando').length, 2);
  const narrowed = searchHvsc(index, 'hubbard commando');
  assert.equal(narrowed.length, 2, 'both Commando tunes are by Hubbard');
  assert.equal(searchHvsc(index, 'hubbard monty')[0].title, 'Monty on the Run');
  assert.equal(searchHvsc(index, 'hubbard arkanoid').length, 0, 'a word that matches nothing rules the tune out');
});

test('the exact title ranks above the variation', () => {
  const results = searchHvsc(index, 'commando');
  assert.equal(results[0].title, 'Commando');
  assert.equal(results[1].title, 'Commando Remix');
});

test('a composer can be searched by name alone', () => {
  const results = searchHvsc(index, 'drax');
  assert.equal(results.length, 1);
  assert.equal(results[0].group, 'Drax');
  assert.equal(results[0].collection, 'MUSICIANS');
});

test('the search does not care about case, spaces or underscores', () => {
  assert.equal(hvscNormalize('Monty_on_the_Run'), 'monty on the run');
  assert.equal(searchHvsc(index, 'MONTY ON THE RUN').length, 1);
  assert.equal(searchHvsc(index, 'cybernoid ii')[0].group, 'Tel, Jeroen');
});

test('an empty query returns nothing rather than everything', () => {
  assert.deepEqual(searchHvsc(index, ''), []);
  assert.deepEqual(searchHvsc(index, '   '), []);
  assert.deepEqual(searchHvsc(null, 'commando'), []);
});

test('the result carries the path, so playing needs no upload', () => {
  const [first] = searchHvsc(index, 'test tune');
  assert.equal(first.path, '/SD/C64Music/DEMOS/T/Testgroup/Test_Tune.sid');
});

test('the stored size stays sane for a real collection', () => {
  const many = [];
  for (let i = 0; i < 1000; i++) many.push({path: `/SD/C64Music/MUSICIANS/H/Hubbard_Rob/Tune_${i}.sid`, size: 4096});
  const big = buildHvscIndex(many);
  const perItem = hvscIndexBytes(big) / big.count;
  assert.ok(perItem < 200, `${perItem.toFixed(0)} bytes per tune would make 50,000 of them unwieldy`);
});

test('composer A–Z reaches the whole collection and late ratings rise before paging', () => {
  const paths=Array.from({length:240},(_,i)=>({
    path:`/HVSC/MUSICIANS/H/Hubbard_Rob/Tune_${String(i).padStart(3,'0')}.sid`,size:4096,
  }));
  paths.push({path:'/HVSC/MUSICIANS/T/Tel_Jeroen/Cybernoid.sid',size:4096});
  const large=buildHvscIndex(paths);
  const groups=hvscComposerGroups(large,'H');
  assert.deepEqual(groups,[{name:'Hubbard, Rob',count:240}]);
  const late='MUSICIANS/H/Hubbard_Rob/Tune_239.sid';
  const full=browseHvsc(large,{collection:'MUSICIANS',letter:'H',composer:'Hubbard, Rob',ratings:{[late]:5}});
  assert.equal(full.length,240);
  assert.equal(full[0].title,'Tune 239');
  assert.equal(full.slice(120,240).length,120,'a second page can reach the rest');
  assert.equal(browseHvsc(large,{collection:'MUSICIANS',letter:'T'}).length,1);
});

/* -------------------------------------------------------------- ratings -- */

const {HVSC_MAX_STARS, hvscRatingKey, validateHvscRatings, setHvscRating, hvscRating,
  sortByHvscRating} = require('../src/sid/hvsc.js');

test('a rating hangs on the path inside the collection', () => {
  // The same tune, two different places on disk - one rating.
  assert.equal(hvscRatingKey('/Users/a/HVSC/C64Music/MUSICIANS/H/Hubbard_Rob/Commando.sid'),
    hvscRatingKey('/Volumes/Extern/C64Music/MUSICIANS/H/Hubbard_Rob/Commando.sid'));
});

test('only whole stars from one to five survive', () => {
  assert.deepEqual(validateHvscRatings({a: 3, b: 0, c: 6, d: -1, e: 'x', f: 4.4}), {a: 3, f: 4});
  assert.deepEqual(validateHvscRatings(null), {});
  assert.deepEqual(validateHvscRatings('nonsense'), {});
  assert.equal(HVSC_MAX_STARS, 5);
});

test('clicking the star a tune already has clears the rating', () => {
  const path = 'MUSICIANS/H/Hubbard_Rob/Commando.sid';
  const rated = setHvscRating({}, path, 4);
  assert.equal(hvscRating(rated, path), 4);
  const raised = setHvscRating(rated, path, 5);
  assert.equal(hvscRating(raised, path), 5);
  assert.equal(hvscRating(setHvscRating(raised, path, 5), path), 0, 'the same star again removes it');
});

test('rating does not change the map it was given', () => {
  const before = {'GAMES/A/Arkanoid.sid': 2};
  const after = setHvscRating(before, 'GAMES/A/Arkanoid.sid', 5);
  assert.equal(before['GAMES/A/Arkanoid.sid'], 2, 'the old map is untouched');
  assert.equal(after['GAMES/A/Arkanoid.sid'], 5);
});

test('sorting puts rated tunes first and keeps the order inside a group', () => {
  const results = searchHvsc(index, 'hubbard');
  const ratings = setHvscRating(setHvscRating({}, results[2].path, 5), results[1].path, 3);
  const sorted = sortByHvscRating(results, ratings);
  assert.deepEqual(sorted.map(item => item.title), [results[2].title, results[1].title, results[0].title]);
  assert.deepEqual(sortByHvscRating(results, {}).map(item => item.title), results.map(item => item.title),
    'without ratings the search order stays as it was');
});

/* --------------------------------------------------------------- access -- */

const {hvscPathAllowed, hvscRootFromIndex, hvscReason} = require('../src/sid/hvsc.js');

test('only files below the chosen folder may be read', () => {
  const root = '/Users/t/Musik/HVSC';
  assert.equal(hvscPathAllowed(root, `${root}/C64Music/MUSICIANS/A/Alien_WOW/A_Real_Hit.sid`), true);
  assert.equal(hvscPathAllowed(root, `${root}/../../.ssh/id_rsa`), false, 'no way out through ..');
  assert.equal(hvscPathAllowed(root, '/Users/t/Musik/HVSC2/x.sid'), false, 'a longer name is not the folder');
  assert.equal(hvscPathAllowed(root, root), false, 'the folder itself is not a file');
  assert.equal(hvscPathAllowed('', '/etc/passwd'), false, 'no folder chosen means nothing is allowed');
});

test('after a restart the folder comes back out of the stored index', () => {
  // The bug: the main process kept the folder only in memory, so after a
  // restart every read was refused although the list was there.
  const stored = buildHvscIndex([{path: '/Users/t/Musik/HVSC/C64Music/GAMES/A/Arkanoid.sid', size: 4096}],
    {root: '/Users/t/Musik/HVSC'});
  const root = hvscRootFromIndex(stored);
  assert.equal(root, '/Users/t/Musik/HVSC');
  assert.equal(hvscPathAllowed(root, stored.items[0].p), true);
  assert.equal(hvscRootFromIndex(null), '', 'nothing stored means nothing allowed');
  assert.equal(hvscRootFromIndex({items: [], root: '/x'}), '', 'a version mismatch unlocks nothing');
});

test('the error text drops the wrapping the layers add', () => {
  assert.equal(hvscReason(new Error("Error invoking remote method 'c64:hvsc': Error: Diese Datei liegt außerhalb des HVSC-Ordners.")),
    'Diese Datei liegt außerhalb des HVSC-Ordners.');
  assert.equal(hvscReason(new Error('Plain trouble')), 'Plain trouble');
  assert.equal(hvscReason(null), '');
});
