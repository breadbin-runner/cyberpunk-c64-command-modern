/* Design profile, app side.
 *
 * The editor lives in its own window. What stays here is small on purpose:
 * apply the stored profile before the first paint, and follow live previews
 * the editor sends through the main process.
 *
 * Colours, type and density go into a stylesheet rule rather than onto
 * <html>. The app redefines --font-main on .c64-root, one level below <html>,
 * and the closer definition wins - which is why changing the typeface used to
 * do nothing. designTokenCss() targets `html .c64-root` to outrank that rule.
 *
 * The module order cannot be CSS: `order` would move the tiles visually but
 * leave keyboard focus in the old sequence. The navigation and the home grid
 * read it through useDesignLayout() and re-render in the new order. */

let currentDesignLayout = {};
const designLayoutListeners = new Set();

function applyDesignProfile(profile) {
  const clean = validateDesignProfile(profile);
  document.documentElement.dataset.commandTheme = clean.layout.theme || 'studio';
  let sheet = document.getElementById('design-tokens');
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.id = 'design-tokens';
    document.head.append(sheet);
  }
  sheet.textContent = designTokenCss(clean.tokens, clean.layout);
  currentDesignLayout = clean.layout;
  for (const listener of designLayoutListeners) listener(currentDesignLayout);
}

/** React.useState rather than the bare useState: this file is emitted ahead of
 *  the app's own `const { useState } = React` line. */
function useDesignLayout() {
  const [layout, setLayout] = React.useState(currentDesignLayout);
  React.useEffect(() => {
    designLayoutListeners.add(setLayout);
    setLayout(currentDesignLayout);
    return () => designLayoutListeners.delete(setLayout);
  }, []);
  return layout;
}

(function initDesignProfile() {
  if (typeof window === 'undefined' || !window.c64Desktop) return;
  const bridge = window.c64Desktop;
  applyDesignProfile(bridge.designProfile);
  bridge.onDesignProfile?.(profile => applyDesignProfile(profile));
})();
