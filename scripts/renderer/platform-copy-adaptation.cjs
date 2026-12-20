'use strict';
const assert=require('node:assert/strict');

// The preserved source came from a Mac-only build. These are presentation
// strings, not file paths or transport commands. One neutral wording serves
// the macOS and Windows packages without changing any action or data flow.
module.exports=source=>{
  const replacements=[
    ['The macOS reduced-motion setting','The system reduced-motion setting'],
    ['copied to Mac files. Use Save to Mac','copied to local files. Use Save to computer'],
    ['from the Mac','from this computer'],
    ['FROM MAC','FROM COMPUTER'],
    ['Download to Mac','Save to computer'],
    ['Save to Mac','Save to computer'],
    ['Prepare Mac files','Prepare local files'],
    ['No Mac files selected.','No local files selected.'],
    ['Mac files','Local files'],
    ['MAC FILES','LOCAL FILES'],
    ['Import WAV audio, prepare 8-bit mono samples and export PCM or REU data images.',
      'Import WAV audio, play it on your Ultimate and export PCM or REU files.'],
    ['Launch PRG and CRT files or play SID and MOD music from this computer or directly from an open disk image.',
      'Launch PRG and CRT or play SID and MOD from this computer. PRG and SID also work from an open disk image.'],
    ['const availableCount = modules.filter(module => !(module.ultimate && !ultimateEnabled)).length;\n  const blockedCount = modules.length - availableCount;',
      'const blockedCount = modules.filter(module => module.ultimate && !ultimateEnabled).length;'],
    ['{blockedCount ? `${availableCount} OF ${modules.length} AVAILABLE · ${blockedCount} REQUIRE ULTIMATE` : `${availableCount} OF ${modules.length} AVAILABLE`}',
      '{blockedCount ? `${modules.length} FUNCTIONS · ${blockedCount} NEED ULTIMATE` : `${modules.length} FUNCTIONS`}'],
  ];
  for(const [before,after] of replacements){
    assert.ok(source.includes(before),`Missing platform copy: ${before}`);
    source=source.split(before).join(after);
  }
  return source;
};
