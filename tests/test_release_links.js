const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('assets/plugin-releases.js', 'utf8');
const product = 'Stromvoice', repo = product + '-vst';
const base = `https://github.com/StromschlagProductions/${repo}/releases/download/v1.1/`;
function release() {
  return {draft:false, prerelease:false, tag_name:'v1.1', assets:[
    `${product}-v1.1-Windows-x64-VST3.zip`, `${product}-v1.1-Source.zip`, 'SHA256SUMS.txt',
    `${product}-v1.1-100.png`, `${product}-v1.1-BUILDINFO.json`, `${product}-v1.1-Testprotokoll.md`
  ].map(name => ({name, state:'uploaded', browser_download_url:base+name}))};
}
async function apply(data, live=true, reject=false, current="v1.0") {
  const link={href:'verified-windows-v1.0',getAttribute:()=>repo,closest:()=>card};
  const version={textContent:current,parentElement:{hidden:false}};
  const source={href:'verified-source-v1.0'}, checksums={href:'verified-sha-v1.0'};
  const image={src:'https://example.test/verified-v1.0.png'}, screenshot={href:'verified-image-v1.0'};
  const elements={'a[data-source-repo]':source,'a[data-checksums-repo]':checksums,'.visual img':image,'.screenshot-link':screenshot,'[data-version-of]':version};
  const card={hasAttribute:()=>live,getAttribute:()=>product,querySelector:selector=>elements[selector]};
  const document={querySelectorAll:selector=>selector==='a[data-release-repo]'?[link]:[version]};
  const fetch=()=>reject?Promise.reject(Error('API unavailable')):Promise.resolve({ok:true,json:()=>Promise.resolve(data)});
  vm.runInNewContext(code,{document,fetch,URL});
  await new Promise(resolve=>setImmediate(resolve));
  return {windows:link.href,source:source.href,checksums:checksums.href,image:image.src,screenshot:screenshot.href,version:version.textContent};
}
(async()=>{
  const unchanged=await apply(release(),true,true);
  const complete=await apply(release());
  assert.equal(complete.version,'v1.1');assert.equal(complete.source,base+product+'-v1.1-Source.zip');
  assert.equal(complete.windows,base+product+'-v1.1-Windows-x64-VST3.zip');
  assert.equal(complete.checksums,base+'SHA256SUMS.txt');assert.equal(complete.image,complete.screenshot);
  for(const name of [`${product}-v1.1-Source.zip`,`${product}-v1.1-BUILDINFO.json`,`${product}-v1.1-Testprotokoll.md`]) {
    const partial=release();partial.assets=partial.assets.filter(a=>a.name!==name);
    assert.deepEqual(await apply(partial),unchanged);
  }
  for(const flag of ['draft','prerelease']) {const invalid=release();invalid[flag]=true;assert.deepEqual(await apply(invalid),unchanged);}
  const foreign=release();foreign.assets[1].browser_download_url='https://example.test/foreign.zip';
  assert.deepEqual(await apply(foreign),unchanged);
  const legacy=await apply(release(),false);
  assert.equal(legacy.windows,base+product+'-v1.1-Windows-x64-VST3.zip');assert.equal(legacy.version,'v1.1');
  assert.equal(legacy.source,'verified-source-v1.0');
  const newerStatic=await apply(release(),true,true,'v1.1');
  const stale=release();stale.tag_name='v1.0';stale.assets=stale.assets.map(a=>({...a,name:a.name.replaceAll('v1.1','v1.0'),browser_download_url:a.browser_download_url.replaceAll('v1.1','v1.0')}));
  assert.deepEqual(await apply(stale,true,false,'v1.1'),newerStatic,'cached older API response cannot downgrade verified v1.1 card');
  console.log('PASS complete LIVE SERIES updates, atomic fallback for incomplete/draft/prerelease/foreign/API failure, and existing card updates');
})().catch(error=>{console.error(error);process.exit(1);});
