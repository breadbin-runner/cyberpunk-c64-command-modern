/* Läuft als Erstes in jedem Fenster und noch vor dem Startbild. Design, Akzentfarbe und
 * Scanlines stehen danach am <html>, wo neonkern.css sie auch außerhalb der App findet. */
function markDesign(profile) {
  const root = document.documentElement, system = profile?.system;
  root.dataset.commandTheme = profile?.layout?.theme || 'studio';
  root.dataset.scanlines = String(system?.scanlines !== false);
  for (const [name, value] of [['--nk-accent', system?.accent], ['--nk-hot', system?.hot]]) {
    if (/^#[0-9a-f]{6}$/i.test(value || '')) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
}
markDesign(window.c64Desktop?.designProfile);
