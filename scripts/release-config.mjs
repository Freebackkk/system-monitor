import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function releaseConfig({repo,publicKey,tag,version}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo??'')) throw Error('Invalid GitHub repository');
  if (!publicKey?.trim() || !/^[A-Za-z0-9+/=\r\n]+$/.test(publicKey.trim())) throw Error('Missing or invalid TAURI_UPDATER_PUBLIC_KEY; use the complete Tauri .pub file contents');
  if (!/^\d+\.\d+\.\d+$/.test(version) || tag !== 'v'+version) throw Error('Stable release tag must match the app version');
  return {
    bundle:{createUpdaterArtifacts:true},
    plugins:{updater:{pubkey:publicKey.trim(),endpoints:[`https://github.com/${repo}/releases/latest/download/latest.json`],windows:{installMode:'passive'}}}
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const pkg = JSON.parse(readFileSync('package.json','utf8'));
 const base = JSON.parse(readFileSync('src-tauri/tauri.conf.json','utf8'));
 const cargo = readFileSync('src-tauri/Cargo.toml','utf8').match(/^version\s*=\s*"([^"]+)"/m)?.[1];
 if(pkg.version!==base.version || cargo!==pkg.version) throw Error('Versions differ between package.json, Cargo.toml and tauri.conf.json');
 const config=releaseConfig({repo:process.env.GITHUB_REPOSITORY,publicKey:process.env.TAURI_UPDATER_PUBLIC_KEY,tag:process.env.GITHUB_REF_NAME,version:pkg.version});
 if(!process.env.TAURI_SIGNING_PRIVATE_KEY?.trim()) throw Error('TAURI_SIGNING_PRIVATE_KEY secret missing');
 writeFileSync('src-tauri/tauri.release.conf.json', JSON.stringify(config,null,2)+'\n');
 console.log('Release config generated for v'+pkg.version);
}
