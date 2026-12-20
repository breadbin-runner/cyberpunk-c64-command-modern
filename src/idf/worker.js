'use strict';
let flipAlphabet;
self.onmessage=({data})=>{
  const {kind,banks,bytes,h,patterns,box,seq}=data;
  try{
    if(kind==='init'){flipAlphabet=FlipVision.alphabet(banks);self.postMessage({kind});return;}
    if(kind==='learn'){
      self.postMessage({kind,seq,bits:FlipVision.feature(FlipVision.unpack(bytes,h),h,box),h,box});
      return;
    }
    self.postMessage({kind,seq,...FlipVision.inspect(bytes,h,flipAlphabet,patterns)});
  }catch{self.postMessage({kind:'error',seq});}
};
