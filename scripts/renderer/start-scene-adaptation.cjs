'use strict';
const assert = require('node:assert/strict');

// The initial HTML owns launch and replay. Device operations use their own
// components and never load the original combined five-panel background.
module.exports = function removeLegacyLaunch(source) {
  const art = source.indexOf('const SYSTEM_ANIMATION_B64 =');
  const disk = source.indexOf('  disk: {', source.indexOf('const SYSTEM_ANIMATION_CONFIG =', art));
  assert.ok(art >= 0 && disk > art, 'Expected original artwork and disk configuration');
  source = source.slice(0, art) + 'const SYSTEM_ANIMATION_EXIT_MS = 200;\nconst SYSTEM_ANIMATION_CONFIG = {\n' + source.slice(disk);
  source = source.replace(/^    focus: SYSTEM_ANIMATION_FOCUS\[\d\],\n/gm, '');
  const legacy = source.indexOf('  if(!isBoot && !animation.drive1541)');
  const end = source.indexOf('\n});', legacy);
  assert.ok(legacy >= 0 && end > legacy, 'Expected old five-panel presentation');
  source = source.slice(0, legacy) + '  return <SystemOperationIndicator animation={animation} title={title} detail={detail}/>;' + source.slice(end);
  return source.replace('  const isBoot = animation.type === "boot";\n','');
};
