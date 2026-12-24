'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
// Official Electron 44.13.3 darwin-arm64 archive SHA-256:
// ec1389a42e478861756d7d5d3ff57c32ae91ba925d364d6e3df1719fdef56ca6
// Hash of the unmodified framework extracted from that verified archive.
const upstreamHash='565cca66b43598034efa1893d381304a1653ca84ce0c34a0be2d39d74bc1f77a';
const {readProvider}=require('./private-needles.cjs');
const dictionaryPrefix=Buffer.from('74696d65646f776e6c6966656c6566746261636b636f64656461746173686f77','hex');
function offsets(bytes,needle=readProvider()){if(!needle)return [];const text=bytes.toString('latin1').toLowerCase(),out=[];let index=-1;while((index=text.indexOf(needle,index+1))>=0)out.push(index);return out;}
function classifyFramework(packaged,original,needle=readProvider()){
 if(!needle)return null;
 if(crypto.createHash('sha256').update(original).digest('hex')!==upstreamHash)throw Error('The upstream Electron framework does not match the pinned official build.');
 const current=offsets(packaged,needle),baseline=offsets(original,needle);
 if(current.length!==103||current.length!==baseline.length||current.some((value,index)=>value!==baseline[index]))throw Error('Provider occurrences differ from the pinned upstream framework.');
 const begin=original.indexOf(dictionaryPrefix),length=122784;
 if(begin<0||!packaged.subarray(begin,begin+length).equals(original.subarray(begin,begin+length)))throw Error('The Brotli static dictionary differs from upstream.');
 let dictionary=0,searchURLs=0,constants=0;
 for(const position of current){
  if(!packaged.subarray(position-64,position+160).equals(original.subarray(position-64,position+160)))throw Error('A provider occurrence differs from upstream.');
  if(position>=begin&&position<begin+length){dictionary++;continue;}
  const start=packaged.lastIndexOf(0,position)+1,end=packaged.indexOf(0,position),value=packaged.subarray(start,end).toString('ascii');
  if(value.startsWith('https://')){
   const host=new URL(value).hostname;
   if(!(host.endsWith('.'+needle+'.com')||host==='search.'+needle+'.co.jp'||host==='search.'+needle+'apis.jp'))throw Error('An upstream provider URL has an unexpected host.');
   searchURLs++;
  }else if([`SEARCH_ENGINE_${needle.toUpperCase()}`,`SEARCH_ENGINE_${needle.toUpperCase()}_JP`].includes(value))constants++;
  else throw Error('A provider occurrence is not an approved upstream search-table entry.');
 }
 if(dictionary!==3||searchURLs!==98||constants!==2)throw Error('Unexpected upstream provider occurrence categories.');
 return {verifiedUpstream:true,upstreamSha256:upstreamHash,total:current.length,dictionary,searchURLs,constants};
}
function defaultUpstream(){return path.join(path.dirname(require.resolve('electron/package.json')),'dist/Electron.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework');}
function inspectFramework(file){const needle=readProvider();return needle?classifyFramework(fs.readFileSync(file),fs.readFileSync(defaultUpstream()),needle):null;}
if(require.main===module){try{console.log(JSON.stringify(inspectFramework(path.resolve(process.argv[2]||'')),null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={classifyFramework,defaultUpstream,inspectFramework,offsets};
