const MODERN_MODULE_HINTS = {
  media: ['Dateien vom Computer öffnen und den Start auf dem Ultimate vorbereiten. Der Schalter steuert die Dateiauswahl auf dem Startdeck.', 'Open files from your computer and prepare to launch them on the Ultimate. This switch controls the file picker on the launch deck.'],
  files: ['Lokale Dateien vorbereiten und Dateien auf dem Ultimate durchsuchen und übertragen.', 'Prepare local files and browse or transfer files on the Ultimate.'],
  flip: ['Disketten wechseln und gespeicherte Disk-Sets verwalten.', 'Change disks and manage saved disk sets.'],
  hvsc: ['SID-Musik suchen, auf dem Computer oder dem Ultimate anhören und sammeln.', 'Find SID music, listen on your computer or Ultimate, and collect tracks.'],
  remote: ['Ultimate-Menü, Live-Tastatur, Laufwerke und Systemaktionen bedienen.', 'Operate the Ultimate menu, live keyboard, drives and system controls.'],
};

function CommandModuleSettings({ prefs, enabled, onPreference }) {
  const flags = prefs.modules || {};
  // The persistent "media" switch controls the file picker on the home workspace.
  const modules = [...new Set(['media', ...MODERN_PRIMARY_PAGES.filter(id => id !== 'home'), ...MODERN_TOOL_PAGES])];
  const active = modules.filter(id => moduleOn(flags, id));
  const deviceOnly = active.filter(id => !modernLocalPage(id));
  const setModule = (id, on) => {
    const next = { ...flags, [id]: on };
    onPreference('modules', next);
    const startPages = modernStartPages(next);
    if (!startPages.includes(prefs.startPage)) {
      onPreference('startPage', startPages.find(page => page !== 'home' && page !== 'tools' && (enabled || modernLocalPage(page))) || 'home');
    }
  };
  return <section className="cx-settings-section cx-module-settings">
    <div className="cx-module-head">
      <h3>{CommandI18n.message('pair.e5d232bcbac4')}</h3>
      <span role="status">{`${active.length} of ${modules.length} modules switched on`}</span>
      <WorkspaceButton icon="refresh" onClick={() => onPreference('modules', normalizeModuleFlags(null))} disabled={active.length === modules.length}>Switch all on</WorkspaceButton>
    </div>
    <div className="cx-module-grid">
      {modules.map(id => {
        const tool = MODERN_TOOLS.find(item => item.id === id);
        const hint = tool ? modernText(...tool.description) : modernText(...MODERN_MODULE_HINTS[id]);
        return <AppSwitch key={id} label={modernPageName(id)} checked={moduleOn(flags,id)} onChange={on => setModule(id,on)} hint={hint}/>;
      })}
    </div>
    {!enabled && deviceOnly.length > 0 && <p className="dw-hint cx-status-line">{modernText(
      `Ultimate ausgeschaltet · Gesperrte Bereiche (${deviceOnly.length}) — `,
      `Ultimate switched off · Unavailable workspaces (${deviceOnly.length}) — `
    ) + deviceOnly.map(modernPageName).join(', ')}</p>}
    {active.length === 0 && <p className="dw-hint">{CommandI18n.message('pair.0bae31a13e8f')}</p>}
  </section>;
}
