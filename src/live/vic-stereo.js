// The audio thread owns one continuous stereo queue. No per-block Web Audio
// sources: their edges must never overlap, even when the renderer is busy.
const VIC_TARGET_SECONDS=0.145;
class VicStereo extends AudioWorkletProcessor {
  constructor(){
    super();
    this.mask=16383;
    this.ring=new Int16Array((this.mask+1)*2);
    this.read=0;this.write=0;
    this.running=false;
    this.inputHz=47983;
    this.offset=0;
    this.fade=0;
    this.port.onmessage=({data})=>this.enqueue(data.pcm,data.height,data.pcmAt);
  }
  enqueue(pcm,height,pcmAt){
    this.pcmAt=pcmAt;
    const pairs=pcm.length>>1;
    this.inputHz=height===240?47940:47983;
    // Do not play stale audio after sleep. Restart from the most recent
    // target duration with a short fade. Normal IPC batches span 20 to 160 ms.
    for(let i=0;i<pairs;i++){
      const p=((this.write+i)&this.mask)*2;
      this.ring[p]=pcm[i*2];this.ring[p+1]=pcm[i*2+1];
    }
    this.write+=pairs;
    if(this.write-this.read>this.inputHz*0.25){
      this.read=this.write-Math.ceil(this.inputHz*VIC_TARGET_SECONDS);
      this.running=false;
    }
  }
  process(inputs,outputs){
    const left=outputs[0][0],right=outputs[0][1],hz=this.inputHz;
    const queued=(this.write-this.read)/hz;
    if(!this.running){
      if(queued<VIC_TARGET_SECONDS)return true;
      this.running=true;this.offset=0;this.fade=0;
    }
    // Smooth differences in the two clocks. Ignore short delivery jitter.
    this.offset+=(queued-VIC_TARGET_SECONDS-this.offset)*(left.length/sampleRate/3);
    const correction=Math.max(-0.002,Math.min(0.002,this.offset*0.04));
    const step=hz*(1+correction)/sampleRate;
    // Map the oldest pending sample to the receive clock. Publish at most
    // once per delivery, only when audio is actually being rendered.
    if(Number.isFinite(this.pcmAt)){
      this.port.postMessage({at:this.pcmAt-queued*1000,time:currentTime});
      this.pcmAt=undefined;
    }
    for(let i=0;i<left.length;i++){
      const pair=Math.floor(this.read);
      if(pair+1>=this.write){this.running=false;break;}
      const a=(pair&this.mask)*2,b=((pair+1)&this.mask)*2,f=this.read-pair;
      // Fade only at startup and when approaching an actual underrun.
      this.fade=Math.min(1,this.fade+1/(0.003*sampleRate));
      const gain=Math.min(this.fade,(this.write-1-this.read)/(hz*0.003))/32768;
      const s=this.ring;
      left[i]=(s[a]+f*(s[b]-s[a]))*gain;
      right[i]=(s[a+1]+f*(s[b+1]-s[a+1]))*gain;
      this.read+=step;
    }
    return true;
  }
}
registerProcessor('vic-stereo',VicStereo);
