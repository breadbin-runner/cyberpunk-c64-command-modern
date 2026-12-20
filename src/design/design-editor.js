/* Design editor window.
 *
 * Lives in its own window so the app stays fully visible at its real size
 * while you work — a side panel would either cover part of it or squeeze it
 * across a breakpoint, and then you would be judging a layout you never see.
 *
 * Plain DOM on purpose. The editor keeps its own fixed dark styling, so it can
 * never become unreadable because of the very colours it is editing.
 *
 * Preview and persistence are separate: moving a control sends the draft to
 * the app window through the main process, nothing else. Only "Save" reaches
 * the disk, and closing without saving hands the app its saved state back. */

(function designEditor() {
  const bridge = window.c64Desktop;
  const root = document.getElementById('editor');
  if (!bridge || !root) return;
  bridge.customFont?.('read').then(async result=>{
    const url=result?.font?.url;
    if(!result?.ok||!safeCustomFontURL(url))return;
    await new FontFace('Command User',`url(${url})`).load();
    const style=document.createElement('style');style.textContent=customFontFaces(url);document.head.append(style);
  }).catch(()=>{});
  const t = text => (window.CommandI18n ? window.CommandI18n.text(text) : text);

  /* The draft is a whole profile: colours and type in tokens, the module order
     and density in layout. Presets change tokens only, so choosing a look
     never throws away an arrangement you made. */
  const clone = profile => ({tokens: {...profile.tokens}, layout: {...profile.layout,
    ...(profile.layout.order ? {order: [...profile.layout.order]} : {})}});
  document.title = t('Theme editor');
  let saved = clone(validateDesignProfile(bridge.designProfile));
  let draft = clone(saved);
  let menuOpen = false;
  let previewQueued = false;
  let saving = false;
  const past = [], future = [];
  let gesture = null;
  let activeTab = 'colors';
  const expandedGroups = new Set();
  const isMac = /Mac/i.test(navigator.platform);

  const valueOf = name => draft.tokens[name] ?? DESIGN_TOKENS.get(name).fallback;
  const canonical = profile => JSON.stringify(validateDesignProfile(profile), (key, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
  const dirty = () => canonical(draft) !== canonical(saved);
  const changedCount = () => Object.keys(draft.tokens).length + Object.keys(validateDesignLayout(draft.layout)).length;
  const moduleOrder = () => validateDesignLayout(draft.layout).order || [...DESIGN_NAV_ORDER];
  const profileOf = state => ({version: 1, tokens: state.tokens, layout: validateDesignLayout(state.layout)});
  const undoLabel = window.CommandI18n?.language === 'de' ? 'Rückgängig' : 'Undo';
  const redoLabel = t('Redo');

  function finishGesture() {
    if (!gesture) return;
    if (canonical(gesture.profile) !== canonical(draft)) {
      past.push(gesture);
      future.length = 0;
    }
    gesture = null;
  }

  function edit(label, change, control = null) {
    if (gesture && gesture.control !== control) finishGesture();
    const before = clone(draft);
    change();
    if (canonical(before) === canonical(draft)) return;
    if (control) gesture ||= {profile: before, label, control};
    else {
      past.push({profile: before, label});
      future.length = 0;
    }
  }

  function stepHistory(redo) {
    finishGesture();
    const source = redo ? future : past, destination = redo ? past : future;
    if (!source.length) return;
    const step = source.pop();
    destination.push({profile: clone(draft), label: step.label});
    draft = clone(step.profile);
    queuePreview();
    build();
    const action = redo ? 'redo' : 'undo';
    const button = root.querySelector('[data-action="' + action + '"]');
    (button.disabled ? root.querySelector('[data-action="' + (redo ? 'undo' : 'redo') + '"]') : button).focus();
    note((redo ? redoLabel : undoLabel) + ' · ' + step.label);
  }

  /* Slider drags fire dozens of events a second; one message per frame is
     plenty for a live preview and keeps the IPC channel quiet. */
  function queuePreview() {
    if (previewQueued) return;
    previewQueued = true;
    requestAnimationFrame(() => {
      previewQueued = false;
      bridge.previewDesignProfile(profileOf(draft));
    });
  }

  function setToken(name, value, continuous = false) {
    const checked = validateDesignValue(name, value);
    if (checked === null) return;
    edit(t(DESIGN_TOKENS.get(name).label), () => {
      if (checked === DESIGN_TOKENS.get(name).fallback) delete draft.tokens[name];
      else draft.tokens[name] = checked;
    }, continuous ? name : null);
    queuePreview();
    refresh();
  }

  function element(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value !== false && value !== null && value !== undefined) node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children) if (child) node.append(child);
    return node;
  }

  /* ---------------------------------------------------------------- rows -- */

  function controlFor(token) {
    if (token.type === 'color') {
      const picker = element('input', {
        type: 'color', class: 'de-color', value: valueOf(token.name),
        'aria-label': t(token.label),
        oninput: event => setToken(token.name, event.target.value, true),
        onchange: finishGesture, onblur: finishGesture,
      });
      return element('span', {class: 'de-color-control'},
        element('output', {class: 'de-color-code', text: valueOf(token.name).toUpperCase()}), picker);
    }
    if (token.type === 'font') {
      const select = element('select', {
        class: 'de-select', 'aria-label': t(token.label),
        onchange: event => setToken(token.name, event.target.value),
      });
      for (const option of DESIGN_FONT_OPTIONS) {
        // Each option is shown in its own face, so the choice is visible
        // before it is made.
        const node = element('option', {value: option.value, text: t(option.label)});
        node.style.fontFamily = option.value;
        select.append(node);
      }
      select.value = valueOf(token.name);
      return select;
    }
    const unit = token.type === 'ms' ? 'ms' : 'px';
    const range = element('input', {
      type: 'range', class: 'de-range', min: String(token.min), max: String(token.max),
      value: String(parseInt(valueOf(token.name), 10)), 'aria-label': t(token.label),
      oninput: event => setToken(token.name, `${event.target.value}${unit}`, true),
      onchange: finishGesture, onblur: finishGesture,
    });
    const readout = element('output', {class: 'de-readout', text: valueOf(token.name)});
    return element('span', {class: 'de-slider'}, range, readout);
  }

  function rowFor(token) {
    const row = element('div', {class: 'de-row', 'data-token': token.name},
      element('div', {class: 'de-label'},
        element('span', {class: 'de-name', text: t(token.label)}),
        element('span', {class: 'de-hint', text: t(token.hint)}),
      ),
      element('div', {class: 'de-control'}, controlFor(token)),
      element('button', {
        type: 'button', class: 'de-reset', title: t('Back to default'), 'aria-label': t('Back to default'),
        text: '\u21BA',
        onclick: () => { edit(t(token.label), () => { delete draft.tokens[token.name]; }); queuePreview(); build(); },
      }),
    );
    if (token.type === 'font') {
      row.append(element('p', {class: 'de-font-preview', text: t('Preview: READY. Ärger über Öl, Grüße')}));
    }
    if (token.contrastWith) row.append(element('p', {class: 'de-contrast', role: 'status'}));
    return row;
  }

  /* --------------------------------------------------------- arrangement -- */

  function setLayout(key, value) {
    edit(t(key === 'order' ? 'Module order' : 'Density'), () => {
      draft.layout = validateDesignLayout({...draft.layout, [key]: value});
    });
    queuePreview();
    build();
  }

  function densityRow() {
    const current = validateDesignLayout(draft.layout).density || 'normal';
    const choices = element('div', {class: 'de-segments', role: 'group', 'aria-label': t('Density')});
    for (const density of DESIGN_DENSITIES) {
      choices.append(element('button', {
        type: 'button', class: 'de-segment', 'aria-pressed': String(density.id === current),
        text: t(density.label),
        onclick: () => setLayout('density', density.id),
      }));
    }
    return element('div', {class: 'de-row de-layout-row', 'data-layout': 'density'},
      element('div', {class: 'de-label'},
        element('span', {class: 'de-name', text: t('Density')}),
        element('span', {class: 'de-hint', text: t('Scales every spacing step; text size stays')}),
      ),
      element('div', {class: 'de-control'}, choices),
      element('button', {
        type: 'button', class: 'de-reset', title: t('Back to default'), 'aria-label': t('Back to default'),
        text: '\u21BA', disabled: current === 'normal',
        onclick: () => setLayout('density', undefined),
      }),
    );
  }

  function orderRow() {
    const order = moduleOrder();
    const list = element('ol', {class: 'de-order', 'aria-label': t('Module order')});
    order.forEach((id, index) => {
      const module = DESIGN_MODULES.find(item => item.id === id);
      const label = window.CommandI18n?.language === 'de' ? module.de : module.label;
      const move = step => {
        const next = [...order];
        [next[index], next[index + step]] = [next[index + step], next[index]];
        setLayout('order', next);
        // Keep focus on the moved module so repeated presses keep moving it.
        requestAnimationFrame(() => root.querySelector(`[data-order="${id}"] [data-step="${step}"]`)?.focus());
      };
      list.append(element('li', {class: 'de-order-item', 'data-order': id},
        element('span', {class: 'de-order-name', text: label}),
        element('button', {type: 'button', class: 'de-step', 'data-step': '-1', disabled: index === 0,
          'aria-label': `${label}: ${t('Move up')}`, text: '\u25B2', onclick: () => move(-1)}),
        element('button', {type: 'button', class: 'de-step', 'data-step': '1', disabled: index === order.length - 1,
          'aria-label': `${label}: ${t('Move down')}`, text: '\u25BC', onclick: () => move(1)}),
      ));
    });
    const changed = Boolean(validateDesignLayout(draft.layout).order);
    return element('div', {class: 'de-row de-layout-row', 'data-layout': 'order'},
      element('div', {class: 'de-label'},
        element('span', {class: 'de-name', text: t('Module order')}),
        element('span', {class: 'de-hint', text: t('Number shortcuts stay the same when workspaces move.')}),
      ),
      element('div', {class: 'de-control'}),
      element('button', {
        type: 'button', class: 'de-reset', title: t('Back to default'), 'aria-label': t('Back to default'),
        text: '\u21BA', disabled: !changed,
        onclick: () => setLayout('order', undefined),
      }),
      list,
    );
  }

  /* ------------------------------------------------------------- presets -- */

  function presetCard(preset) {
    const card = element('button', {
      type: 'button', class: 'de-preset', 'data-preset': preset.id,
      onclick: () => {
        edit(t(preset.label), () => {
          const palette = Object.fromEntries(Object.entries(draft.tokens).filter(([name]) => DESIGN_TOKENS.get(name)?.type !== 'color'));
          draft.tokens = validateDesignTokens({...palette, ...preset.tokens});
          draft.layout = validateDesignLayout({...draft.layout, theme: preset.theme});
        });
        queuePreview();
        build();
        note(t('Look applied. Adjust anything below, then save.'));
      },
    },
    element('span', {class: 'de-swatches'},
      swatch(preset.swatch[0]), swatch(preset.swatch[1])),
    element('span', {class: 'de-preset-name', text: t(preset.label)}),
    );
    return card;
  }
  function swatch(color) {
    const node = element('span', {class: 'de-swatch'});
    node.style.background = color;
    return node;
  }

  function tokenGroup(id) { return DESIGN_GROUPS.find(group => group.id === id); }
  function rowsFor(group, names) {
    return group.tokens.filter(token => !names || names.includes(token.name)).map(rowFor);
  }
  function extraGroup(key, label, rows) {
    return element('details', {class: 'de-extra', open: expandedGroups.has(key)},
      element('summary', {text: t(label), onclick: () => {
        if (expandedGroups.has(key)) expandedGroups.delete(key);
        else expandedGroups.add(key);
      }}),
      element('div', {class: 'de-extra-body'}, ...rows));
  }

  function tabContent() {
    const panel = element('section', {class: 'de-tab-panel', id: `de-panel-${activeTab}`,
      role: 'tabpanel', 'aria-labelledby': `de-tab-${activeTab}`});
    if (activeTab === 'colors') {
      const group = tokenGroup('colors');
      const common = ['--bg', '--text', '--highlight', '--selected'];
      panel.append(element('h2', {class: 'de-group', text: t('Important colors')}),
        element('p', {class: 'de-intro', text: t('Start with the four colors you see most often.')}),
        ...rowsFor(group, common),
        extraGroup('more-colors', 'Show more colors', group.tokens.filter(token => !common.includes(token.name)).map(rowFor)));
    } else if (activeTab === 'type') {
      const group = tokenGroup('type');
      const common = ['--font-main', '--fs-md', '--fs-xl'];
      panel.append(element('h2', {class: 'de-group', text: t('Typography')}),
        ...rowsFor(group, common),
        extraGroup('more-type', 'More text sizes', group.tokens.filter(token => !common.includes(token.name)).map(rowFor)));
    } else {
      panel.append(element('h2', {class: 'de-group', text: t('Arrangement')}),densityRow(),orderRow());
    }
    return panel;
  }

  /* --------------------------------------------------------------- build -- */

  function setMenuOpen(open, focusLast = false) {
    menuOpen = open;
    const trigger = root.querySelector('.de-more');
    const menu = root.querySelector('.de-menu');
    trigger.setAttribute('aria-expanded', String(open));
    menu.hidden = !open;
    if (open) menu.querySelector(focusLast ? 'button:last-child' : 'button').focus();
    else trigger.focus();
  }

  function menuKeys(event) {
    const items = Array.from(event.currentTarget.querySelectorAll('button'));
    const index = items.indexOf(document.activeElement);
    const next = {ArrowDown:(index+1)%items.length, ArrowUp:(index+items.length-1)%items.length, Home:0, End:items.length-1};
    if (event.key === 'Tab') {
      setMenuOpen(false);
    } else if (event.key in next) {
      event.preventDefault();
      items[next[event.key]].focus();
    }
  }

  function build() {
    const oldScroll = root.querySelector('.de-body')?.scrollTop || 0;
    root.textContent = '';

    const header = element('header', {class: 'de-head'},
      element('div', {class: 'de-head-title'},
        element('img', {class: 'de-icon', src: './assets/design-editor-icon.svg', alt: ''}),
        element('div', {}, element('h1', {text: t('Theme editor')}),
          element('span', {class: 'de-count', role: 'status'}))),
      element('div', {class:'de-history', role:'group', 'aria-label':undoLabel+' / '+redoLabel},
        ...[false,true].map(redo => element('button', {type:'button', class:'de-btn', 'data-action':redo?'redo':'undo',
          'aria-label':redo?redoLabel:undoLabel, 'aria-keyshortcuts':(isMac?'Meta':'Control')+(redo?'+Shift':'')+'+Z',
          onclick:()=>stepHistory(redo)},
          element('span', {'aria-hidden':'true', text:redo?'↷':'↶'}), element('span', {class:'de-history-word',text:redo?redoLabel:undoLabel})))),
    );

    const body = element('main', {class: 'de-body'});
    body.append(element('h2', {class: 'de-group', text: t('Themes')}));
    const presets = element('div', {class: 'de-presets'});
    for (const preset of DESIGN_PRESETS) presets.append(presetCard(preset));
    body.append(presets);

    const tabs = element('div', {class: 'de-tabs', role: 'tablist', 'aria-label': t('Design areas')});
    for (const tab of [
      {id:'colors',label:'Colors'}, {id:'type',label:'Typography'},
      {id:'layout',label:'Arrangement'},
    ]) tabs.append(element('button', {
      type: 'button', class: 'de-tab', id: `de-tab-${tab.id}`, role: 'tab',
      'aria-selected': String(activeTab === tab.id), 'aria-controls': `de-panel-${tab.id}`,
      text: t(tab.label),
      onclick: () => { activeTab = tab.id; menuOpen = false; build(); root.querySelector('.de-body').scrollTop = 0;
        root.querySelector(`#de-tab-${tab.id}`)?.focus(); },
      onkeydown: event => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        const order = ['colors', 'type', 'layout'];
        const next = (order.indexOf(tab.id) + (event.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length;
        root.querySelector(`#de-tab-${order[next]}`)?.click();
      },
    }));
    body.append(tabs, tabContent());

    const menu = element('div', {class: 'de-menu', id: 'de-actions-menu', role: 'menu', 'aria-labelledby': 'de-actions-trigger', hidden: !menuOpen, onkeydown: menuKeys},
      element('button', {type: 'button', role: 'menuitem', tabindex: '-1', 'data-action': 'defaults', text: t('Reset to defaults'), onclick: () => { menuOpen = false; defaults(); root.querySelector('.de-more').focus(); }}),
      element('button', {type: 'button', role: 'menuitem', tabindex: '-1', text: t('Export to file…'), onclick: exportProfile}),
      element('button', {type: 'button', role: 'menuitem', tabindex: '-1', text: t('Import from file…'), onclick: importProfile}),
    );
    const footer = element('footer', {class: 'de-foot'},
      element('p', {class: 'de-zoom-hint', text: isMac
        ? t('View size: ⌘ + Plus / ⌘ + Minus · ⌘ + 0 resets')
        : t('View size: Ctrl + Plus / Ctrl + Minus · Ctrl + 0 resets')}),
      element('div', {class: 'de-actions'},
        element('button', {type: 'button', class: 'de-btn', 'data-action': 'discard', text: t('Discard'), onclick: discard}),
        element('button', {
          type: 'button', class: 'de-btn de-more', id: 'de-actions-trigger', 'aria-controls': 'de-actions-menu', 'aria-haspopup': 'menu', 'aria-expanded': String(menuOpen),
          title: t('More design actions'), 'aria-label': t('More design actions'), text: '\u22EF',
          onclick: () => setMenuOpen(!menuOpen),
          onkeydown: event => {
            if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
            event.preventDefault();
            setMenuOpen(true, event.key === 'ArrowUp');
          },
        }),
        element('button', {type: 'button', class: 'de-btn is-primary', 'data-action': 'save', text: t('Save'), onclick: save}),
        menu,
      ),
      element('p', {class: 'de-note', role: 'status'}),
    );

    root.append(header, body, footer);
    body.scrollTop = oldScroll;
    refresh();
  }

  function refresh() {
    for (const row of root.querySelectorAll('.de-row[data-token]')) {
      const name = row.dataset.token;
      const changed = name in draft.tokens;
      row.classList.toggle('is-changed', changed);
      row.querySelector('.de-reset').disabled = !changed;
      const readout = row.querySelector('.de-readout');
      if (readout) readout.textContent = valueOf(name).replace('px', ' px').replace('ms', ' ms');
      const colorCode = row.querySelector('.de-color-code');
      if (colorCode) colorCode.textContent = valueOf(name).toUpperCase();
      const contrast = row.querySelector('.de-contrast');
      if (contrast) {
        const weakest = weakestContrast(draft.tokens, name);
        const low = weakest && weakest.ratio < DESIGN_MIN_CONTRAST;
        row.classList.toggle('is-low-contrast', Boolean(low));
        contrast.textContent = low
          ? t(`Contrast ${formatRatio(weakest.ratio)} : 1 · hard to read, aim for at least 4.5 : 1`)
          : '';
      }
    }
    const preview = root.querySelector('.de-font-preview');
    if (preview) preview.style.fontFamily = valueOf('--font-main');
    for (const card of root.querySelectorAll('.de-preset')) {
      const preset = DESIGN_PRESETS.find(item => item.id === card.dataset.preset);
      const colors = Object.fromEntries(Object.entries(draft.tokens).filter(([name]) => DESIGN_TOKENS.get(name)?.type === 'color'));
      const active = draft.layout.theme === preset.theme && canonical({tokens:preset.tokens}) === canonical({tokens:colors});
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', String(active));
    }
    const count = changedCount();
    root.querySelector('.de-count').textContent = dirty()
      ? t('Unsaved changes')
      : count ? t(`${count} changed`) : t('Unchanged');
    root.querySelector('[data-action=save]').disabled = saving || !dirty();
    root.querySelector('[data-action=discard]').disabled = saving || !dirty();
    root.querySelector('[data-action=defaults]').disabled = count === 0;
    const pending = gesture && canonical(gesture.profile) !== canonical(draft);
    const nextUndo = pending ? gesture : past.at(-1);
    const nextRedo = pending ? null : future.at(-1);
    for (const [action,label,next,shortcut] of [['undo',undoLabel,nextUndo,isMac?'⌘Z':'Ctrl+Z'],['redo',redoLabel,nextRedo,isMac?'⇧⌘Z':'Ctrl+Shift+Z']]) {
      const button = root.querySelector('[data-action="'+action+'"]');
      button.disabled = !next;
      button.title = label + (next ? ' · '+next.label : '') + ' (' + shortcut + ')';
    }
  }

  function formatRatio(ratio) {
    const fixed = ratio.toFixed(1);
    return window.CommandI18n?.language === 'de' ? fixed.replace('.', ',') : fixed;
  }

  function note(text, isError = false) {
    const element = root.querySelector('.de-note');
    element.textContent = text;
    element.classList.toggle('is-error', isError);
  }

  /* ------------------------------------------------------------- actions -- */

  async function save() {
    if (saving || !dirty()) return;
    finishGesture();
    const submitted = clone(draft);
    saving = true;
    refresh();
    try {
      const stored = await bridge.saveDesignProfile(profileOf(submitted));
      saved = clone(validateDesignProfile(stored || profileOf(submitted)));
      if (canonical(draft) === canonical(submitted)) draft = clone(saved);
      else queuePreview();
      build();
      note(dirty() ? t('Unsaved changes') : t('Saved. The app keeps this look after a restart.'));
    } catch (error) {
      note(t(`Could not save: ${error.message}`), true);
    } finally {
      saving = false;
      refresh();
    }
  }

  function discard() {
    gesture = null;
    past.length = future.length = 0;
    draft = clone(saved);
    queuePreview();
    build();
    note(t('Back to the last saved state.'));
  }

  function defaults() {
    edit(t('Reset to defaults'), () => { draft = {tokens: {}, layout: {}}; });
    queuePreview();
    build();
    note(t('All values back to default. Save to keep this.'));
  }

  async function exportProfile() {
    setMenuOpen(false);
    try {
      const written = await bridge.exportDesignProfile(profileOf(draft));
      if (written) note(t('Exported.'));
    } catch (error) {
      note(t(`Could not export: ${error.message}`), true);
    }
  }

  async function importProfile() {
    setMenuOpen(false);
    try {
      const imported = await bridge.importDesignProfile();
      if (!imported) return;
      edit(t('Import from file…'), () => { draft = clone(validateDesignProfile(imported)); });
      queuePreview();
      build();
      root.querySelector('.de-more').focus();
      note(t(`Values imported: ${changedCount()}. Save to keep them.`));
    } catch (error) {
      note(t(`Could not read that file: ${error.message}`), true);
    }
  }

  const isTextEntry = node => node?.isContentEditable || node?.matches?.('textarea,input:not([type]),input:is([type=text],[type=search],[type=email],[type=password],[type=url],[type=tel],[type=number])');
  bridge.onDesignHistory?.(action=>{
    // Native Edit menu and accelerator both use the focused control's history.
    if (isTextEntry(document.activeElement)) document.execCommand(action);
    else stepHistory(action === 'redo');
  });
  document.addEventListener('keydown', event => {
    const typing = isTextEntry(event.target);
    if (!typing && !event.defaultPrevented && !event.isComposing && !event.altKey && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      stepHistory(event.shiftKey);
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (dirty()) save();
    }
    if (event.key === 'Escape' && menuOpen) {
      event.preventDefault();
      setMenuOpen(false);
    }
  });

  document.addEventListener('pointerdown', event => {
    if (menuOpen && !event.target.closest('.de-menu,.de-more')) setMenuOpen(false);
  });

  build();
  note(t('Changes show in the app right away. Nothing is stored until you save; closing discards.'));
})();
