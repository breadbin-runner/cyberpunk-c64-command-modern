import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const d = require('../src/design/design-tokens.cjs');
const {DESIGN_FONT_OPTIONS, DESIGN_FONTS, DESIGN_GROUPS, DESIGN_TOKENS, DESIGN_PRESETS, DESIGN_MIN_CONTRAST,
  DESIGN_MODULE_IDS, DESIGN_NAV_ORDER, DESIGN_DENSITIES,
  validateDesignValue, validateDesignTokens, validateDesignLayout, validateDesignProfile, designTokenCss,
  orderByLayout, contrastRatio, weakestContrast} = d;
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

test('every token carries a default that survives its own validation', () => {
  for (const [name, token] of DESIGN_TOKENS) {
    assert.equal(validateDesignValue(name, token.fallback), token.fallback, `${name} declares a default its own rule rejects`);
  }
});

test('every token explains where it shows up', () => {
  for (const [name, token] of DESIGN_TOKENS) assert.ok(token.hint && token.hint.length > 3, `${name} has no hint`);
});

test('groups and the lookup map describe the same set', () => {
  const fromGroups = DESIGN_GROUPS.flatMap(group => group.tokens.map(token => token.name));
  assert.equal(fromGroups.length, DESIGN_TOKENS.size);
  assert.equal(new Set(fromGroups).size, fromGroups.length, 'a token name appears twice');
});

/* The old list offered VT323 and IBM VGA, which the app never embedded. */
test('only typefaces the app can actually render are offered', () => {
  const embedded = ['C64 Pro Mono', 'Command German', 'Command Latin'];
  for (const option of DESIGN_FONT_OPTIONS) {
    const first = option.value.split(',')[0].trim().replace(/'/g, '');
    const isSystem = /^(ui-monospace|-apple-system)$/.test(first);
    assert.ok(isSystem || embedded.includes(first), `${option.label} starts with ${first}, which is not embedded`);
  }
});

/* C64 Pro Mono has no umlauts; the supplements provide them. */
test('the pixel typeface keeps both umlaut supplements', () => {
  const pixel = DESIGN_FONT_OPTIONS.find(option => option.value.includes('C64 Pro Mono'));
  assert.match(pixel.value, /Command German/);
  assert.match(pixel.value, /Command Latin/);
  assert.ok(pixel.value.indexOf('Command German') < pixel.value.indexOf('C64 Pro Mono'),
    'the supplements must come first or they never get a chance to render');
});

test('colours are six-digit hex and nothing else', () => {
  assert.equal(validateDesignValue('--bg', '#AABBCC'), '#aabbcc');
  for (const bad of ['#123', 'red', 'rgb(1,2,3)', '#12345', '#1122334', ' #112233 x']) {
    assert.equal(validateDesignValue('--bg', bad), null, `${bad} slipped through`);
  }
});

test('a custom property is an injection surface, so these stay out', () => {
  for (const attack of ['url(http://example.com/x.png)', 'var(--danger)', '#112233; background:url(http://x)',
    'expression(alert(1))', '#112233)', '12px;}html{display:none']) {
    assert.equal(validateDesignValue('--bg', attack), null, `${attack} slipped through`);
    assert.equal(validateDesignValue('--sp-4', attack), null, `${attack} slipped through`);
    assert.equal(validateDesignValue('--font-main', attack), null, `${attack} slipped through`);
  }
});

test('lengths and durations keep their unit and their range', () => {
  assert.equal(validateDesignValue('--sp-4', ' 12px '), '12px');
  assert.equal(validateDesignValue('--sp-4', '999px'), null);
  assert.equal(validateDesignValue('--sp-4', '12em'), null);
  assert.equal(validateDesignValue('--transition-fast', '300ms'), '300ms');
  assert.equal(validateDesignValue('--transition-fast', '300px'), null);
});

test('a profile is normalised, not repaired', () => {
  const profile = validateDesignProfile({version: 99, tokens: {'--bg': '#112233', '--evil': 'x', '--sp-4': '999px', '--fs-md': '16px'}});
  assert.equal(profile.version, 1);
  assert.deepEqual(profile.tokens, {'--bg': '#112233', '--fs-md': '16px'});
  assert.deepEqual(profile.layout, {});
});

test('rubbish input yields an empty profile instead of throwing', () => {
  for (const bad of [null, undefined, 'text', 42, [], {tokens: 'no'}, {tokens: null}, {layout: 'x'}, {layout: {order: 'x'}}]) {
    assert.deepEqual(validateDesignProfile(bad), {version: 1, tokens: {}, layout: {}});
  }
});

/* ------------------------------------------------------------ layout -- */

test('the module ids match the app\u2019s own list', () => {
  // They cannot share one constant: the app's helpers are emitted before this
  // file in the bundle. This test is what keeps the two lists in step.
  const adaptation = fs.readFileSync(path.join(here, '../scripts/renderer/experience-adaptation.cjs'), 'utf8');
  const match = /const COMMAND_MODULE_IDS=\[([^\]]*)\]/.exec(adaptation);
  assert.ok(match, 'COMMAND_MODULE_IDS not found in experience-adaptation.cjs');
  assert.deepEqual(JSON.parse(`[${match[1]}]`), DESIGN_MODULE_IDS);
});

test('an order keeps known modules once, drops strangers, appends the missing', () => {
  const layout = validateDesignLayout({order: ['light', 'evil', 'light', 'disk']});
  // Named ones first, then whatever the profile did not mention, in default order.
  assert.deepEqual(layout.order, ['light', 'disk', ...DESIGN_MODULE_IDS.filter(id => !['light', 'disk'].includes(id))]);
});

test('a module added later still appears in an old profile', () => {
  const layout = validateDesignLayout({order: ['media', 'disk']});
  for (const id of DESIGN_MODULE_IDS) assert.ok(layout.order.includes(id), `${id} vanished`);
});

test('the default order and normal density are not stored', () => {
  assert.deepEqual(validateDesignLayout({order: [...DESIGN_NAV_ORDER], density: 'normal'}), {});
});

test('only the offered densities are accepted', () => {
  assert.equal(validateDesignLayout({density: 'compact'}).density, 'compact');
  assert.equal(validateDesignLayout({density: 'huge'}).density, undefined);
  assert.equal(validateDesignLayout({density: '0.1'}).density, undefined);
});

test('ordering keeps home first and is stable', () => {
  const pages = ['home', 'disk', 'files', 'remote', 'media', 'light'].map(id => ({id}));
  const ordered = orderByLayout(pages, ['light', 'media', 'disk', 'files', 'remote']).map(page => page.id);
  assert.deepEqual(ordered, ['home', 'light', 'media', 'disk', 'files', 'remote']);
  assert.deepEqual(orderByLayout(pages, undefined).map(page => page.id), pages.map(page => page.id));
});

test('density scales every spacing step and leaves type alone', () => {
  const css = designTokenCss({}, {density: 'compact'});
  assert.match(css, /--sp-16:12px;/);
  assert.match(css, /--sp-64:48px;/);
  assert.doesNotMatch(css, /--fs-/);
  assert.match(designTokenCss({}, {density: 'spacious'}), /--sp-16:20px;/);
});

test('density starts from the user\u2019s own spacing, not the default', () => {
  assert.match(designTokenCss({'--sp-16': '20px'}, {density: 'compact'}), /--sp-16:15px;/);
});

test('an invalid density produces no spacing rules', () => {
  assert.equal(designTokenCss({}, {density: 'huge'}), '');
});

/* The typeface bug: the app redefines --font-main on .c64-root, one level
   below <html>. A value set on <html> alone never reached the interface. */
test('the stylesheet outranks the app\u2019s own .c64-root rule', () => {
  const css = designTokenCss({'--font-main': DESIGN_FONTS[1]});
  assert.match(css, /^html:root,html \.c64-root\{/, 'needs html .c64-root, which beats plain .c64-root');
  assert.match(css, /--font-main:ui-monospace/);
});

test('the stylesheet builder never emits an unvalidated value', () => {
  assert.equal(designTokenCss({'--bg': 'red;}body{display:none'}), '');
  assert.equal(designTokenCss({'--evil': '#112233'}), '');
  assert.equal(designTokenCss({}), '');
  const css = designTokenCss({'--bg': '#112233', '--sp-4': '6px'});
  assert.equal((css.match(/\{/g) || []).length, 1);
  assert.equal((css.match(/\}/g) || []).length, 1);
});

test('contrast follows the WCAG definition', () => {
  assert.equal(contrastRatio('#000000', '#ffffff').toFixed(1), '21.0');
  assert.equal(contrastRatio('#777777', '#777777').toFixed(1), '1.0');
  assert.equal(contrastRatio('#ffffff', '#000000'), contrastRatio('#000000', '#ffffff'), 'order must not matter');
  assert.equal(contrastRatio('red', '#000000'), null);
});

test('the purple that prompted this is flagged as unreadable', () => {
  const weakest = weakestContrast({'--text-secondary': '#2d1f5c'}, '--text-secondary');
  assert.ok(weakest.ratio < 1.5, `expected about 1.4, got ${weakest.ratio}`);
  assert.ok(weakest.ratio < DESIGN_MIN_CONTRAST);
});

test('the defaults are readable', () => {
  for (const name of ['--text', '--text-secondary']) {
    assert.ok(weakestContrast({}, name).ratio >= DESIGN_MIN_CONTRAST, `${name} fails with the default palette`);
  }
});

test('every preset is readable, so picking one can never lock anyone out', () => {
  for (const preset of DESIGN_PRESETS) {
    for (const name of ['--text', '--text-secondary']) {
      const weakest = weakestContrast(preset.tokens, name);
      assert.ok(weakest.ratio >= DESIGN_MIN_CONTRAST,
        `${preset.label}: ${name} is ${weakest.ratio.toFixed(2)} : 1 against ${weakest.surface}`);
    }
  }
});

test('every preset survives validation intact', () => {
  for (const preset of DESIGN_PRESETS) {
    const kept = validateDesignTokens(preset.tokens);
    for (const [name, value] of Object.entries(preset.tokens)) {
      if (value === DESIGN_TOKENS.get(name).fallback) continue;
      assert.equal(kept[name], value, `${preset.label}: ${name} was dropped by its own schema`);
    }
  }
});
