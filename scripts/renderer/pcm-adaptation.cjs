'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
module.exports = source => {
  const read = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');
  const replace = (before, after) => { assert.equal(source.split(before).length - 1, 1, 'PCM Studio anchor: ' + before.slice(0, 80)); source = source.replace(before, after); };
  replace('<div className="cc-header-status-row">','<div className="cc-header-status-row"><div id="sid-background-transport" />');
  replace('        <div className={activePage === "hvsc" ? "" : "cc-hidden-page"}>', '        <div className={activePage === "pcm" ? "" : "cc-hidden-page"}><PcmStudio active={activePage === "pcm"} playerProps={{enabled:ultimateEnabled,host:savedUltimateHost,password:savedUltimatePassword,onOpenConnection:()=>setShowUltimateConnection(true)}} /></div>\n        <div className={activePage === "hvsc" ? "" : "cc-hidden-page"}>');
  replace('    transfers: "UPLOADS · DOWNLOADS · QUEUE",', '    transfers: "UPLOADS · DOWNLOADS · QUEUE",\n    pcm: "WAV · PCM · REU",');
  return read('pcm/pcm-audio.js') + '\n' + read('pcm/pcm-player-graphics.js') + '\n' + read('pcm/pcm-player.js') + '\n' + read('pcm/pcm-project.js') + '\n' + read('pcm/pcm-device.js') + '\n' + read('pcm/pcm-player-panel.jsx') + '\n' + read('pcm/pcm-studio.jsx') + '\n' + source;
};
