'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
module.exports=function adaptDeviceConcept(source) {
  function replaceOnce(existing, replacement) {
    assert.equal(source.split(existing).length,2,'Device presentation anchor: '+existing.slice(0,70));
    source=source.replace(existing,()=>replacement);
  }
  const earlyReturn="if(preferencesRef.current.reducedMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){setSystemAnimation(null);setBootComplete(true);return {finish(){}};}";
  replaceOnce(earlyReturn,"const reducedMotion=preferencesRef.current.reducedMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;\n    if(type==='boot' && reducedMotion){setSystemAnimation(null);setBootComplete(true);return {finish(){}};}");
  replaceOnce('const minimum = Number(options.minimum ?? config.minimum);',"const minimum = !reducedMotion && (type==='boot' || options.drive1541) ? Number(options.minimum ?? config.minimum) : 0;");
  replaceOnce('drive1541: options.drive1541','reducedMotion, drive1541: reducedMotion ? null : options.drive1541');
  replaceOnce('  return (\n    <div\n      className={`system-animation-layer',"  if(!isBoot && !animation.drive1541) return <SystemOperationIndicator animation={animation} title={title} detail={detail}/>;\n  return (\n    <div\n      className={`system-animation-layer");
  replaceOnce('const nextInfo = await request("/v1/info");','const reply = await request("/v1/info");\n      const nextInfo = reply.info || reply;');
  replaceOnce('<div hidden={activePage==="media"} className={`cc-connection-summary cx-connection-summary', '<div hidden={activePage==="media" || activePage==="remote"} className={`cc-connection-summary cx-connection-summary');
  replaceOnce("actionFeedback && activePage==='remote'", "actionFeedback?.kind==='error' && activePage==='remote'");
  replaceOnce('`CONNECTED${ultimateConnection.firmware ? ` · U64 ${ultimateConnection.firmware}` : ""}`','CommandI18n.message("pair.511a2d6f0d53")');
  replaceOnce('<span>{ultimateConnection.state === "ONLINE" ? "ULTIMATE ONLINE" : ultimateConnection.state === "CONNECTING" ? "ULTIMATE CONNECTING" : "ULTIMATE OFFLINE"}</span>', '');
  replaceOnce('onMessage(`Ultimate online · Firmware ${nextInfo.firmware_version || "unknown"} · REST check successful.`);','onMessage("");');
  replaceOnce('const activity = animate ? onSystemAnimation?.(activePage === "light"', 'const activity = animate && activePage !== "remote" ? onSystemAnimation?.(activePage === "light"');
  const confirmation = source.match(/^      \{activePage === "remote" && confirmAction && <div className="c64-dialog-backdrop".*$/m);
  assert.ok(confirmation, 'Device confirmation dialog missing');
  replaceOnce(confirmation[0], `      {activePage === "remote" && confirmAction && <DeviceConfirmation action={confirmAction} available={isReady}
        onCancel={() => setConfirmAction(null)} onConfirm={() => {
          setConfirmAction(null);
          run(confirmAction.label, confirmAction.path);
        }}/>}`);
  const prefix=['device/system-operation.jsx','device/device-confirmation.jsx','device/jiffy-control.jsx'].map(file=>fs.readFileSync(path.join(__dirname,'../../src',file),'utf8')).join('\n');
  return prefix+'\n'+source;
};
