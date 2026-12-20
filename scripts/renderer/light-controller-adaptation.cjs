'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=function adaptLightController(source){
  function replaceBlock(first,after,replacement){
    const start=source.indexOf(first),end=source.indexOf(after,start+1);
    assert.ok(start>=0&&end>start&&source.indexOf(first,start+1)===-1,'Light controller anchor: '+first);
    source=source.slice(0,start)+replacement+source.slice(end);
  }
  replaceBlock('  const emptyLed = () =>','  const origin = () =>','');
  replaceBlock('  const findConfigValue = (data, item) =>','  const normaliseDrives = (payload) =>',`
  const {caseLed,setCaseLed,keyboardLed,setKeyboardLed,readCaseLed,readKeyboardLed,writeLed,applyLedPreset,
    ledPresetBank,setLedPresetBank,activeLedPreset,lightSceneStatus}=useLightStudioController({
      host,password,activePage,request,restSupported,busy,connectionEpoch,ledReads,ledWriteLock,setLedWriting
    });
`);
  replaceBlock('  useEffect(() => {\n    if (activePage === "light" && restSupported() && !ledWriteLock.current)',
    '  if (!["remote", "media", "light"].includes(activePage))','');
  source=source.replace('      await readCaseLed();','      await readCaseLed(false);')
    .replace('      await readKeyboardLed();','      await readKeyboardLed(false);');
  return fs.readFileSync(path.join(__dirname,'../../src/device/light-studio-controller.js'),'utf8')+'\n'+source;
};
