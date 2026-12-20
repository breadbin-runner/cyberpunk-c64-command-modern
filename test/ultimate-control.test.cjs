'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,id}=require('./fixtures/control.cjs');
const {createControl}=require('../src/device/ultimate-control.cjs');
const clock={speed:' 2',turbo:'Manual'};
test('ARMSIDs change independently, preserve the mixer and restore the original pair',async()=>{
  const x=setup(),before=x.current();
  await x.apply({arm1:'6581'});
  assert.deepEqual(x.current(),{...before,arm1:'6581'});
  assert.deepEqual(x.log,[{'SID Socket 1: ARMSID':{'Fundamental Mode':'6581'}}]);
  await x.apply({arm2:'6581'});
  await x.restore();
  assert.deepEqual(x.current(),before);
  assert.equal(x.backups.size,0);
  x.device.drop=true;
  await assert.rejects(x.apply({arm1:'6581',arm2:'6581'}),{code:'CONTROL_ROLLBACK'});
  assert.deepEqual(x.current(),before);
  assert.equal(x.backups.size,0);
});
test('Model changes require an active ARMSID and supported mode even during recovery',async()=>{
  const x=setup();
  x.sockets['SID Detected Socket 1']='6581';
  x.sockets['SID Socket 2']='Disabled';
  const {fields}=await x.controller.run('read',x.device,{id});
  assert.ok(!fields.arm1&&!fields.arm2&&fields.socket1&&fields.ulti1);
  for(const k of ['arm1','arm2'])await assert.rejects(x.apply({[k]:'6581'}),{code:'CONTROL_FIELD'});
  x.sockets['SID Socket 2']='Enabled';
  x.data.arm2.values=['8580'];
  await assert.rejects(x.apply({arm2:'6581'}),{code:'CONTROL_FIELD'});
  x.data.arm2.values=['6581','8580','Auto'];
  await assert.rejects(x.apply({arm2:'Auto'}),{code:'CONTROL_FIELD'});
  assert.equal(x.log.length,0);
  await x.apply({arm2:'6581'});
  x.sockets['SID Detected Socket 2']='8580';
  await assert.rejects(x.restore(),{code:'CONTROL_FIELD'});
  assert.equal(x.log.length,1);assert.equal(x.backups.size,1);
  x.sockets['SID Detected Socket 2']='ARMSID';
  assert.equal(await x.controller.shutdown(),0);assert.equal(x.current().arm2,'8580');
});
test('Hardware reads actual firmware choices without writing, retains padded MHz and missing controls',async()=>{
  const {controller,device,log,data}=setup();
  delete data.scan;
  const {fields,meta}=await controller.run('read',device,{id});
  assert.equal(fields.speed.current,' 1');assert.equal(fields.scan,undefined);
  assert.deepEqual(fields.speed.values,data.speed.values);
  assert.equal(meta.sids[1].mode,'8580');assert.equal(log.length,0);
});
test('Hardware restores the first baseline across presets, including after process restart',async()=>{
  const x=setup(),before=x.current();
  await x.apply(clock);await x.apply({speed:' 4',size:'8 MB',iec:'Disabled'});
  assert.equal(x.current().size,'8 MB');
  const restarted=createControl(x.storage);
  const state=await restarted.run('read',x.device,{id});
  assert.equal(state.entries.speed.before,' 1');
  assert.equal(state.entries.speed.after,' 4');
  await restarted.run('restore',x.device,{id});
  assert.deepEqual(x.current(),before);assert.equal(x.backups.size,0);
});
test('A lost reply after a partial profile write rolls back only changes from that attempt',async()=>{
  const x=setup();await x.apply(clock);const prior=x.current();x.device.drop=true;
  await assert.rejects(x.apply({size:'8 MB',iec:'Disabled'}),{code:'CONTROL_ROLLBACK'});
  assert.deepEqual(x.current(),prior);assert.equal(x.backups.size,1);
  assert.equal(await x.controller.shutdown(),0);assert.equal(x.current().speed,' 1');
});
test('Reject stale previews, malformed firmware values, flash and network edits, busy devices and wrong ID',async()=>{
  const x=setup(),old=x.current();x.data.speed.current=' 4';
  await assert.rejects(x.apply(clock,old),{code:'CONTROL_STALE'});
  for(const patch of [{speed:'2'},{speed:' 2'},{size:'1 GB'},{password:'x'},{'configs:save_to_flash':'yes'},{constructor:'bad'}])
    await assert.rejects(x.apply(patch),{code:'CONTROL_FIELD'});
  x.device.inUse=true;
  await assert.rejects(x.apply(clock),{code:'CONTROL_BUSY'});
  x.device.id='different';
  await assert.rejects(x.apply(clock),{code:'CONTROL_DEVICE'});
  assert.equal(x.log.length,0);assert.equal(x.backups.size,0);
});
test('Preserve settings changed by the user after applying and keep a recoverable record',async()=>{
  const x=setup();await x.apply(clock);x.data.speed.current='12';
  await assert.rejects(x.restore(),{code:'CONTROL_CONFLICT'});
  assert.equal(await x.controller.shutdown(),1);assert.equal(x.current().speed,'12');
  assert.equal(x.log.length,1);assert.equal(x.backups.size,1);
});
test('Clean shutdown serializes with a pending write and restores the original settings',async()=>{
  const x=setup(),before=x.current();
  const change=x.apply({...clock,reu:'GeoRAM Mode',size:'512 KB',ulti1:'OFF'});
  await assert.rejects(x.apply({joy:'Swapped'}),{code:'CONTROL_BUSY'});
  const stop=x.controller.shutdown();await change;
  assert.equal(await stop,0);assert.deepEqual(x.current(),before);
  assert.equal(x.backups.size,0);
});
