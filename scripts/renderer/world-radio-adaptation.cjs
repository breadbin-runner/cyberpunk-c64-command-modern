'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=source=>{
 const read=f=>fs.readFileSync(path.join(__dirname,'../../src',f),'utf8');
 const stations=JSON.parse(fs.readFileSync(path.join(__dirname,'../../weltradio/stations.json'),'utf8')).map(({id,name,country,genre},i)=>({id,name,country,genre,index:i+1}));
 const anchor='        <div className={activePage === "pcm" ? "" : "cc-hidden-page"}>';
 assert.equal(source.split(anchor).length-1,1);
 source=source.replace(anchor,'        {activePage === "radio" && <WorldRadioPanel osLink={osLink} enabled={ultimateEnabled} host={savedUltimateHost} password={savedUltimatePassword} />}\n'+anchor);
 source=source.replace('    pcm: "WAV · PCM · REU",','    pcm: "WAV · PCM · REU",\n    radio: "SENDERKATALOG · STEREO · REU",');
 return 'const WORLD_RADIO_STATIONS='+JSON.stringify(stations)+';\n'+read('radio/station-discovery.jsx')+'\n'+read('radio/world-radio-panel.jsx')+'\n'+source;
};
