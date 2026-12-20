'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [de,en]=process.argv.slice(2);if(!de||!en)throw Error('Usage: node scripts/add-i18n-pair.cjs "Deutsch" "English"');
const file=path.join(__dirname,'../src/i18n/pairs.json'),pairs=JSON.parse(fs.readFileSync(file,'utf8'));
const id='pair.'+crypto.createHash('sha256').update(JSON.stringify([de,en])).digest('hex').slice(0,12);
if(pairs[id]&&(pairs[id].de!==de||pairs[id].en!==en))throw Error('Translation key collision');
pairs[id]={en,de};fs.writeFileSync(file,JSON.stringify(pairs,null,2)+'\n');console.log(`CommandI18n.message('${id}')`);
