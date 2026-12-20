// Shared verbatim with the sandboxed renderer by workspace-adaptation.
// Add versions per capability only after a real-device check. A compatible
// stream does not certify menu labels, SID routing or a built-in ROM.
const FirmwareSupport=(()=>{
  const tested=Object.freeze({
    live:Object.freeze(['1.2.1']),
    wifiMenu:Object.freeze(['1.2.1']),
    sidLight:Object.freeze(['1.2.1']),
    studioLight:Object.freeze(['1.2.1']),
    jiffy:Object.freeze(['1.2.1'])
  });
  const names={live:'Live video',wifiMenu:'Wi-Fi pause',sidLight:'SID lighting',studioLight:'Studio lighting',jiffy:'JiffyDOS'};
  const supports=(key,version)=>Object.hasOwn(tested,key)&&tested[key].includes(version);
  function message(key,version,tr){
    const keys=Array.isArray(key)?key:[key];
    const value=typeof version==='string'&&/^[a-zA-Z0-9._+ -]{1,48}$/.test(version)?version:tr('Unknown');
    const template=keys.length===1?
      '%feature% was tested with Ultimate firmware %tested%. Your firmware is %current%. Please check for an app update.':
      'These features were tested with Ultimate firmware %tested% only — %feature%. Your firmware is %current%. Please check for an app update.';
    return tr(template).replace('%feature%',keys.map(k=>tr(names[k])).join(', '))
      .replace('%tested%',tested[keys[0]].join(', ')).replace('%current%',value);
  }
  return Object.freeze({tested,supports,message});
})();
if(typeof module==='object'&&module.exports)module.exports=FirmwareSupport;
