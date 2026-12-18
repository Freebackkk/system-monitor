import {test} from 'node:test';
import assert from 'node:assert/strict';
import {releaseConfig} from '../scripts/release-config.mjs';
const valid={repo:'Freebackkk/system-monitor',publicKey:'dGVzdA==',tag:'v0.1.0',version:'0.1.0'};
test('signed update config uses HTTPS GitHub release',()=>{
 const cfg=releaseConfig(valid);
 assert.equal(cfg.bundle.createUpdaterArtifacts,true);
 assert.equal(cfg.plugins.updater.pubkey,'dGVzdA==');
 assert.equal(cfg.plugins.updater.endpoints[0],'https://github.com/Freebackkk/system-monitor/releases/latest/download/latest.json');
 assert.equal(cfg.plugins.updater.windows.installMode,'passive');
});
test('rejects missing key',()=>assert.throws(()=>releaseConfig({...valid,publicKey:''})));
test('rejects mismatched tag',()=>assert.throws(()=>releaseConfig({...valid,tag:'v0.2.0'})));
test('rejects untrusted repo path',()=>assert.throws(()=>releaseConfig({...valid,repo:'https://example.com/fake'})));
test('rejects prerelease tags in stable pipeline',()=>assert.throws(()=>releaseConfig({...valid,version:'0.1.0-beta.1',tag:'v0.1.0-beta.1'})));
