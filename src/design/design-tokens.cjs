'use strict';
/* Design tokens: one definition, used by the main process to validate what it
   writes to disk, by the app window to apply a profile, and by the editor
   window to build its controls. A schema that drifts between writer and
   reader is worse than no schema.

   Every value passes validateDesignValue() before it reaches a stylesheet. A
   CSS custom property is a small injection surface (url(), var() chains,
   unbalanced braces), so the rule is allow-list by pattern, never
   "reject what looks bad". */

/* Only typefaces that actually exist. The app embeds C64 Pro Mono plus two
   supplements — Command German and Command Latin — because C64 Pro Mono has
   no umlauts. The original stack keeps both supplements, otherwise every
   German text loses its Ä, Ö, Ü and ß. System fonts carry umlauts natively. */
const DESIGN_FONT_OPTIONS = [
  {label: 'C64 Pro Mono', value: "'Command German', 'Command Latin', 'C64 Pro Mono', ui-monospace, monospace"},
  {label: 'System monospace', value: 'ui-monospace, SFMono-Regular, Menlo, monospace'},
  {label: 'System sans serif', value: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif'},
];
const DESIGN_FONTS = DESIGN_FONT_OPTIONS.map(option => option.value);

/* hint says where a token shows up, because "Text, secondary" tells nobody
   what will change. contrastWith lists the surfaces a text colour sits on. */
const DESIGN_GROUPS = [
  {
    id: 'colors',
    label: 'Colors',
    tokens: [
      {name: '--bg', label: 'Background', hint: 'The surface behind everything', type: 'color', fallback: '#071221'},
      {name: '--panel', label: 'Panels', hint: 'Cards, lists and dialogs', type: 'color', fallback: '#122338'},
      {name: '--panel-dark', label: 'Recessed panels', hint: 'Input fields and inner areas', type: 'color', fallback: '#0b192a'},
      {name: '--header', label: 'Header', hint: 'The bar at the top', type: 'color', fallback: '#081424'},
      {name: '--text', label: 'Text', hint: 'Main text and headings', type: 'color', fallback: '#f3f6fb', contrastWith: ['--bg', '--panel']},
      {name: '--text-secondary', label: 'Muted text', hint: 'Side notes, sizes, status lines', type: 'color', fallback: '#b4c3d6', contrastWith: ['--bg', '--panel']},
      {name: '--highlight', label: 'Highlight', hint: 'Active buttons and focus', type: 'color', fallback: '#ffda40'},
      {name: '--selected', label: 'Selection', hint: 'The selected row', type: 'color', fallback: '#51e5eb'},
      {name: '--border', label: 'Frames', hint: 'Outlines of panels and buttons', type: 'color', fallback: '#354c65'},
      {name: '--border-light', label: 'Fine lines', hint: 'Dividers inside panels', type: 'color', fallback: '#586f87'},
      {name: '--shadow', label: 'Shadow', hint: 'Depth behind raised elements', type: 'color', fallback: '#000308'},
      {name: '--success', label: 'Success', hint: 'Confirmations and online status', type: 'color', fallback: '#84e3c2'},
      {name: '--warning', label: 'Warning', hint: 'Things that need attention', type: 'color', fallback: '#f2c94c'},
      {name: '--danger', label: 'Error', hint: 'Failures and delete buttons', type: 'color', fallback: '#ff6e5f'},
    ],
  },
  {
    id: 'type',
    label: 'Typography',
    tokens: [
      {name: '--font-main', label: 'Typeface', hint: 'Used for the whole interface', type: 'font', fallback: DESIGN_FONTS[2]},
      {name: '--fs-xs', label: 'Tiny text', hint: 'Captions and badges', type: 'px', min: 8, max: 24, fallback: '11px'},
      {name: '--fs-sm', label: 'Small text', hint: 'Secondary lines', type: 'px', min: 8, max: 26, fallback: '12px'},
      {name: '--fs-md', label: 'Normal text', hint: 'Most of the interface', type: 'px', min: 10, max: 30, fallback: '14px'},
      {name: '--fs-lg', label: 'Large text', hint: 'Section headings', type: 'px', min: 12, max: 40, fallback: '18px'},
      {name: '--fs-xl', label: 'Headings', hint: 'Page titles', type: 'px', min: 14, max: 60, fallback: '26px'},
    ],
  },
  {
    id: 'spacing',
    label: 'Spacing',
    tokens: [
      {name: '--sp-4', label: 'Tightest', hint: 'Gaps inside buttons', type: 'px', min: 0, max: 24, fallback: '4px'},
      {name: '--sp-8', label: 'Tight', hint: 'Between small elements', type: 'px', min: 0, max: 32, fallback: '8px'},
      {name: '--sp-12', label: 'Compact', hint: 'Inside list rows', type: 'px', min: 0, max: 48, fallback: '12px'},
      {name: '--sp-16', label: 'Normal', hint: 'Panel padding', type: 'px', min: 0, max: 64, fallback: '16px'},
      {name: '--sp-24', label: 'Roomy', hint: 'Between panels', type: 'px', min: 0, max: 96, fallback: '24px'},
      {name: '--sp-32', label: 'Wide', hint: 'Section spacing', type: 'px', min: 0, max: 128, fallback: '32px'},
      {name: '--sp-48', label: 'Wider', hint: 'Large sections', type: 'px', min: 0, max: 160, fallback: '48px'},
      {name: '--sp-64', label: 'Widest', hint: 'Page margins', type: 'px', min: 0, max: 200, fallback: '64px'},
    ],
  },
  {
    id: 'frames',
    label: 'Frames and motion',
    tokens: [
      {name: '--border-width', label: 'Frame width', hint: 'Thickness of outlines', type: 'px', min: 0, max: 8, fallback: '2px'},
      {name: '--radius-small', label: 'Corner radius', hint: '0 keeps the pixel look', type: 'px', min: 0, max: 24, fallback: '2px'},
      {name: '--transition-fast', label: 'Fast motion', hint: 'Hover and small changes', type: 'ms', min: 0, max: 1000, fallback: '120ms'},
      {name: '--transition-normal', label: 'Normal motion', hint: 'Panels opening', type: 'ms', min: 0, max: 2000, fallback: '180ms'},
    ],
  },
];

const DESIGN_TOKENS = new Map();
for (const group of DESIGN_GROUPS) for (const token of group.tokens) DESIGN_TOKENS.set(token.name, token);

/* Ready-made looks. Each has been checked for readable contrast by the test
   suite, so picking one can never produce an unreadable interface. */
const DESIGN_PRESETS = [
  {id: 'original', label: 'Blue Studio', swatch: ['#071221', '#51e5eb'], tokens: {}},
  {id: 'night', label: 'Night console', theme: 'night', swatch: ['#101221', '#ffdb46'], tokens: {
    '--bg':'#101221', '--panel':'#1b2133', '--panel-dark':'#10182a', '--header':'#141928',
    '--text':'#f4f3fc', '--text-secondary':'#b9c1d3', '--highlight':'#ffdb46', '--selected':'#67e5e3',
  }},
  {id: 'paper', label: 'Light disk workshop', theme: 'paper', swatch: ['#faf5e8', '#1634be'], tokens: {
    '--bg':'#faf5e8', '--header':'#f6efdf', '--panel':'#fffbef', '--panel-dark':'#eee8da',
    '--text':'#191b25', '--text-secondary':'#464951', '--selected':'#1634be', '--highlight':'#1333c2',
    '--border':'#8c8a83', '--border-light':'#616374', '--success':'#195d43', '--danger':'#9e2535', '--warning':'#805009',
  }},
  {id: 'neonkern', label: 'Neonkern', theme: 'neonkern', swatch: ['#1a1030', '#00e5ff'], tokens: {
    '--bg':'#0b0714', '--panel':'#1a1030', '--panel-dark':'#120b22', '--header':'#0b0714',
    '--text':'#ede6ff', '--text-secondary':'#9a8cc0', '--highlight':'#00e5ff', '--selected':'#00e5ff',
    '--border':'#3a2c5c', '--border-light':'#5a4788', '--shadow':'#000000',
    '--success':'#39ff7a', '--warning':'#fcee0a', '--danger':'#ff2a6d',
  }},
  {id: 'c64', label: 'C64 blue', swatch: ['#352879', '#b8b0ff'], tokens: {
    '--bg': '#352879', '--panel': '#2e2370', '--panel-dark': '#261d5e', '--header': '#2e2370',
    '--text': '#e4e0ff', '--text-secondary': '#c3bcf5', '--highlight': '#b8b0ff', '--selected': '#b8b0ff',
    '--border': '#8f84dc', '--border-light': '#6c5eb5', '--shadow': '#150f33', '--success': '#b8b0ff',
  }},
  {id: 'green', label: 'Green monitor', swatch: ['#021006', '#33ff66'], tokens: {
    '--bg': '#021006', '--panel': '#03170a', '--panel-dark': '#020d05', '--header': '#03170a',
    '--text': '#33ff66', '--text-secondary': '#22c24e', '--highlight': '#33ff66', '--selected': '#33ff66',
    '--border': '#33ff66', '--border-light': '#1f9a41', '--shadow': '#000a03', '--success': '#33ff66',
  }},
  {id: 'amber', label: 'Amber monitor', swatch: ['#120800', '#ffb000'], tokens: {
    '--bg': '#120800', '--panel': '#1a0c00', '--panel-dark': '#0e0600', '--header': '#1a0c00',
    '--text': '#ffb000', '--text-secondary': '#d18f00', '--highlight': '#ffb000', '--selected': '#ffb000',
    '--border': '#ffb000', '--border-light': '#a86f00', '--shadow': '#070300', '--success': '#ffb000',
  }},
];

/* Layout: decisions, not pixel positions. A dragged coordinate would break at
   the first window resize and could never be mapped back to the app's rules;
   an order and a density survive every breakpoint.

   The module ids must match COMMAND_MODULE_IDS in the app. They cannot share
   one constant because the app's helpers are emitted before this file in the
   bundle, so a test compares the two lists instead. Keep stored IDs stable. */
const DESIGN_MODULES = [
  {id: 'disk', label: 'Disk workbench', de: 'Disk-Werkstatt'},
  {id: 'files', label: 'Files', de: 'Dateien'},
  {id: 'remote', label: 'Device control', de: 'Gerät steuern'},
  {id: 'media', label: 'Launch deck', de: 'Startdeck'},
  {id: 'light', label: 'Light studio', de: 'Lichtstudio'},
  {id: 'hvsc', label: 'SID Music', de: 'SID-Musik'},
  {id: 'transfers', label: 'Transfers', de: 'Transferzentrale'},
  {id: 'pcm', label: 'PCM/REU studio', de: 'PCM/REU-Studio'},
  {id: 'radio', label: 'World radio', de: 'Weltradio'},
  {id: 'flip', label: 'Disk Flip', de: 'Disk Flip'},
];
const DESIGN_MODULE_IDS = DESIGN_MODULES.map(module => module.id);
// Display order in Modern's workspace navigation, independent of stored module IDs.
const DESIGN_NAV_ORDER = ['media','files','flip','disk','hvsc','remote','transfers','pcm','radio','light'];
const DESIGN_DENSITIES = [
  {id: 'compact', label: 'Compact', factor: 0.75},
  {id: 'normal', label: 'Normal', factor: 1},
  {id: 'spacious', label: 'Spacious', factor: 1.25},
];

/** Known ids once each, in the stored order; any known id the profile does not
 *  mention is appended in default order. A module added in a later release
 *  therefore shows up instead of silently vanishing from an old profile. */
function validateDesignLayout(layout) {
  const clean = {};
  if (!layout || typeof layout !== 'object') return clean;
  if (['night', 'paper', 'neonkern'].includes(layout.theme)) clean.theme = layout.theme;
  if (Array.isArray(layout.order)) {
    const seen = [];
    for (const id of layout.order) if (DESIGN_MODULE_IDS.includes(id) && !seen.includes(id)) seen.push(id);
    const order = [...seen, ...DESIGN_MODULE_IDS.filter(id => !seen.includes(id))];
    if (order.join() !== DESIGN_NAV_ORDER.join()) clean.order = order;
  }
  if (DESIGN_DENSITIES.some(density => density.id === layout.density) && layout.density !== 'normal') {
    clean.density = layout.density;
  }
  return clean;
}

/** Stable reorder of page-like objects by a layout order. Anything the order
 *  does not name — the home page, an unknown id — keeps its place ahead. */
function orderByLayout(items, order, idOf = item => item.id) {
  if (!Array.isArray(order) || !order.length) return items.slice();
  const rank = id => { const index = order.indexOf(id); return index < 0 ? -1 : index; };
  return items
    .map((item, position) => ({item, position}))
    .sort((a, b) => rank(idOf(a.item)) - rank(idOf(b.item)) || a.position - b.position)
    .map(entry => entry.item);
}

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** @returns the cleaned value, or null if it must not reach a stylesheet. */
function validateDesignValue(name, value) {
  const token = DESIGN_TOKENS.get(name);
  if (!token || typeof value !== 'string') return null;
  const raw = value.trim();
  if (token.type === 'color') return COLOR_PATTERN.test(raw) ? raw.toLowerCase() : null;
  if (token.type === 'font') return DESIGN_FONTS.includes(raw) ? raw : null;
  const unit = token.type === 'ms' ? 'ms' : 'px';
  const match = new RegExp(`^(\\d{1,4})${unit}$`).exec(raw);
  if (!match) return null;
  const number = Number(match[1]);
  return number >= token.min && number <= token.max ? `${number}${unit}` : null;
}

/** Unknown names, wrong types and out-of-range numbers are dropped, not repaired. */
function validateDesignTokens(tokens) {
  const clean = {};
  if (!tokens || typeof tokens !== 'object') return clean;
  for (const [name, value] of Object.entries(tokens)) {
    const checked = validateDesignValue(name, value);
    if (checked !== null && checked !== DESIGN_TOKENS.get(name).fallback) clean[name] = checked;
  }
  return clean;
}

function validateDesignProfile(raw) {
  return {
    version: 1,
    tokens: validateDesignTokens(raw && raw.tokens),
    layout: validateDesignLayout(raw && raw.layout),
  };
}

/** Unter Neonkern ersetzt die Akzentfarbe des Systems die Vorgabe des gleichnamigen
 *  Designs. Im Themeeditor geänderte Farben bleiben, wie sie sind. */
function systemTokens(profile, system) {
  const tokens = {...profile.tokens};
  if (profile.layout.theme !== 'neonkern' || !system) return tokens;
  const preset = DESIGN_PRESETS.find(item => item.id === 'neonkern').tokens;
  for (const [name, value] of [['--selected', system.accent], ['--highlight', system.accent], ['--danger', system.hot]]) {
    if (tokens[name] === preset[name] && COLOR_PATTERN.test(value)) tokens[name] = value;
  }
  return tokens;
}

/** The stylesheet the app window applies. `html .c64-root` outranks the app's
 *  own `.c64-root` rule, which redefines --font-main one level below <html> —
 *  setting the value on <html> alone never reached the interface. */
function designTokenCss(tokens, layout = {}) {
  const declarations = new Map();
  for (const [name, value] of Object.entries(tokens || {})) {
    const checked = validateDesignValue(name, value);
    if (checked !== null) declarations.set(name, checked);
  }
  // Density scales every spacing step, starting from the user's own value
  // where there is one. It never touches type sizes: a denser layout should
  // hold more, not become harder to read.
  const density = DESIGN_DENSITIES.find(item => item.id === validateDesignLayout(layout).density);
  if (density) {
    for (const [name, token] of DESIGN_TOKENS) {
      if (!name.startsWith('--sp-')) continue;
      const base = parseInt(declarations.get(name) || token.fallback, 10);
      declarations.set(name, `${Math.round(base * density.factor)}px`);
    }
  }
  // Button text must contrast with both bright and dark theme accents.
  const highlight = declarations.get('--highlight');
  if (highlight) declarations.set('--action-ink', contrastRatio(highlight, '#ffffff') > contrastRatio(highlight, '#071221') ? '#ffffff' : '#071221');
  const body = [...declarations].map(([name, value]) => `${name}:${value};`).join('');
  return body ? `html:root,html .c64-root{${body}}` : '';
}

/* WCAG 2 relative luminance and contrast ratio. */
function relativeLuminance(hex) {
  const channel = offset => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrastRatio(hexA, hexB) {
  if (!COLOR_PATTERN.test(hexA) || !COLOR_PATTERN.test(hexB)) return null;
  const [light, dark] = [relativeLuminance(hexA), relativeLuminance(hexB)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const DESIGN_MIN_CONTRAST = 4.5;

/** The weakest pairing for one text token against the surfaces it sits on. */
function weakestContrast(tokens, name) {
  const token = DESIGN_TOKENS.get(name);
  if (!token || !token.contrastWith) return null;
  const valueOf = key => (tokens && tokens[key]) || DESIGN_TOKENS.get(key).fallback;
  let weakest = null;
  for (const surface of token.contrastWith) {
    const ratio = contrastRatio(valueOf(name), valueOf(surface));
    if (ratio !== null && (weakest === null || ratio < weakest.ratio)) weakest = {ratio, surface};
  }
  return weakest;
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    DESIGN_FONT_OPTIONS, DESIGN_FONTS, DESIGN_GROUPS, DESIGN_TOKENS, DESIGN_PRESETS, DESIGN_MIN_CONTRAST,
    DESIGN_MODULES, DESIGN_MODULE_IDS, DESIGN_NAV_ORDER, DESIGN_DENSITIES,
    validateDesignValue, validateDesignTokens, validateDesignLayout, validateDesignProfile, systemTokens, designTokenCss,
    orderByLayout,
    contrastRatio, weakestContrast,
  };
}
