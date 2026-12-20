'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const clean=require('../scripts/remove-unused-renderer.cjs');
test('removes only unreferenced, side-effect-free legacy declarations',()=>{
 const source='const IconDisk = () => 1; const IconHome = () => 2; const HEADER_BANNER_B64 = "image"; const HEADER_BANNER_SRC = `data:${HEADER_BANNER_B64}`; const COMMAND_INFO_KEY = sideEffect(); function sample(){const t=(de,en)=>de;const [open,setOpen]=useState(true);const [layoutMode,setLayoutMode]=useState("desktop");return layoutMode;} console.log(IconHome,sample());';
 const result=clean(source);
 assert.doesNotMatch(result,/IconDisk|HEADER_BANNER_B64|HEADER_BANNER_SRC|const t=|setOpen|setLayoutMode/);
 assert.match(result,/IconHome/);assert.match(result,/sideEffect\(\)/);
});
