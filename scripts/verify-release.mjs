import { readFileSync } from 'node:fs';
const pkg=JSON.parse(readFileSync('package.json','utf8'));
const manifest=JSON.parse(readFileSync(process.argv[2]??'latest.json','utf8'));
if(manifest.version.replace(/^v/,'')!==pkg.version) throw Error('Manifest version mismatch');
const entries=Object.entries(manifest.platforms??{}).filter(([k])=>k==='windows-x86_64'||k==='windows-x86_64-nsis');
if(entries.length===0) throw Error('Windows x64 updater manifest missing');
for(const [k,v] of entries){
 const url=new URL(v.url);
 const prefix='/'+process.env.GITHUB_REPOSITORY+'/releases/download/v'+pkg.version+'/';
 if(url.protocol!=='https:'||url.host!=='github.com'||!url.pathname.startsWith(prefix)||!v.signature?.trim()) throw Error('Invalid update metadata: '+k);
}
console.log('Update manifest validated');
