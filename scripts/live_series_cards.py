#!/usr/bin/env python3
"""Render the four LIVE SERIES cards only from complete, publicly verified releases."""
import argparse,hashlib,html,io,json,pathlib,re,struct,zipfile
from build_bundle import OWNER,api,download,validate_zip

PRODUCTS=[
 ('Stromclip','Zero Latency Peak Clipper','Direkter Hard Clipper zur Begrenzung digitaler Sample-Spitzen.'),
 ('Stromvoice','Zero Latency Narrator Channel','Sprachbearbeitung mit zuschaltbarem Broadcast-Klang: adaptive Präsenz, begrenzter Phrasenausgleich und Verdichtung. Bewährte Bereinigung bleibt separat.'),
 ('Stromfinal','Zero Latency Mix Finalizer','Automatischer Live-Finalizer mit materialabhängiger EQ-Anpassung und unabhängig dosierbarer Buskompression.'),
 ('Stromspacer','Intelligent Dialogue Unmasking','Frequenzselektiver Platz für Sprache in Musik und Atmosphäre, gesteuert durch einen externen Sidechain.'),
]
INTRO='Vier Werkzeuge für Live-Musik und Sprache – mit 0 Samples Zusatzlatenz. Für direkte Klangbearbeitung beim Sprechen, Spielen und Performen.'
START='<!-- LIVE-SERIES-START -->';END='<!-- LIVE-SERIES-END -->'

def technical_version(tag):
    if not re.fullmatch(r'v\d+\.\d+(?:\.\d+)?',tag):raise ValueError('Invalid stable version tag')
    parts=tag[1:].split('.')
    return '.'.join(parts+['0']*(3-len(parts)))

def selected_tags(manifest,global_tag=None,overrides=()):
    tags={p:'v1.0' for p,_,_ in PRODUCTS}
    if manifest.exists():tags.update({r['product']:r['version'] for r in json.loads(manifest.read_text())['products'] if r['product'] in tags})
    if global_tag:tags={p:global_tag for p in tags}
    for value in overrides:
        product,tag=value.split('=',1)
        if product not in tags:raise ValueError('Unknown LIVE SERIES product: '+product)
        technical_version(tag);tags[product]=tag
    return tags

def sha(raw):return hashlib.sha256(raw).hexdigest()

def fetch_asset(asset,cache):
    path=cache/asset['name'];path.parent.mkdir(parents=True,exist_ok=True)
    expected=asset.get('digest','').removeprefix('sha256:')
    if path.exists() and expected and sha(path.read_bytes())==expected:return path.read_bytes()
    raw=download(asset['browser_download_url'])
    if expected and sha(raw)!=expected:raise ValueError('GitHub asset digest mismatch: '+asset['name'])
    if len(raw)!=asset['size']:raise ValueError('Release asset size mismatch')
    path.write_bytes(raw);return raw

def verified_product(product,tag,cache):
    repo=product+'-vst';release=api(f'repos/{OWNER}/{repo}/releases/tags/{tag}')
    if not release or release['draft'] or release['prerelease'] or not release.get('published_at'):
        raise ValueError('Published stable release missing: '+repo)
    assets={a['name']:a for a in release['assets'] if a.get('state')=='uploaded'}
    prefix=product+'-'+tag
    required=[prefix+'-Windows-x64-VST3.zip',prefix+'-Source.zip','SHA256SUMS.txt',prefix+'-100.png',prefix+'-BUILDINFO.json',prefix+'-Testprotokoll.md']
    for name in required:
        if name not in assets:raise ValueError('Complete release asset missing: '+repo+'/'+name)
        if not assets[name]['browser_download_url'].startswith(f'https://github.com/{OWNER}/{repo}/releases/download/{tag}/'):
            raise ValueError('Unexpected public release download origin')
    data={name:fetch_asset(assets[name],cache/repo) for name in required}
    checks={name:digest for digest,name in [line.split() for line in data['SHA256SUMS.txt'].decode('utf-8-sig').splitlines()]}
    for name,raw in data.items():
        if name!='SHA256SUMS.txt' and (name not in checks or sha(raw)!=checks[name]):raise ValueError('Published SHA256 mismatch: '+name)
    info=json.loads(data[prefix+'-BUILDINFO.json'])
    commit=info.get('release_commit',info.get('commit'))
    if not commit or info['version']!=technical_version(tag):raise ValueError('Build record missing stable commit/version')
    tag_info=api(f'repos/{OWNER}/{repo}/git/ref/tags/{tag}')
    if tag_info['object']['sha']!=commit:raise ValueError('Release tag does not match tested source')
    run_url=info['validation_run'];match=re.fullmatch(r'https://github.com/'+OWNER+'/'+repo+r'/actions/runs/(\d+)',run_url)
    if not match:raise ValueError('Unexpected native validation record')
    run=api(f'repos/{OWNER}/{repo}/actions/runs/{match[1]}')
    if run['head_sha']!=commit or run['status']!='completed' or run['conclusion']!='success':raise ValueError('Native validation incomplete')
    jobs=api(f'repos/{OWNER}/{repo}/actions/runs/{match[1]}/jobs?per_page=100')['jobs']
    expected_jobs=info['validated_jobs']
    if len(expected_jobs)<3 or any(not any(j['name']==name and j['conclusion']=='success' for j in jobs) for name in expected_jobs):
        raise ValueError('Native platform/sanitizer jobs not successful')
    validate_zip(data[prefix+'-Windows-x64-VST3.zip'],product,tag)
    with zipfile.ZipFile(io.BytesIO(data[prefix+'-Source.zip'])) as source,zipfile.ZipFile(io.BytesIO(data[prefix+'-Windows-x64-VST3.zip'])) as binary:
        if source.testzip() is not None or binary.testzip() is not None:raise ValueError('Published ZIP CRC failure')
        for name in ['third_party/JUCE/LICENSE.md','third_party/JUCE/CMakeLists.txt','third_party/JUCE/modules/juce_audio_processors/juce_audio_processors.cpp','Assets/fonts/selawkb.ttf','Assets/fonts/OFL.txt','LICENSE','THIRD_PARTY.md']:
            if name not in source.namelist():raise ValueError('Full source/license missing: '+name)
        if source.read('Source/PluginProcessor.cpp').replace(b'\r\n',b'\n')==b'':raise ValueError('Empty processor source')
        source_info=json.loads(source.read('docs/BUILDINFO.json'))
        if source_info!=info:raise ValueError('Packaged source provenance differs')
        if 'docs/BUILDINFO.json' in binary.namelist():
            if json.loads(binary.read('docs/BUILDINFO.json'))!=info:raise ValueError('Historical native provenance differs')
        else:
            if info.get('windows_zip_layout')!='bundle-only with legal notices inside Resources/Licenses':raise ValueError('Missing explicit bundle-only provenance')
            if {pathlib.PurePosixPath(n).parts[0] for n in binary.namelist()}!={product+'.vst3'}:raise ValueError('Unexpected loose Windows ZIP files')
            legal=product+'.vst3/Contents/Resources/Licenses/'
            for name in [product+'-LICENSE.txt','THIRD_PARTY.md','Selawik-OFL.txt','Lucide-ISC.txt','JUCE/LICENSE.md','Source-Reference.txt']:
                if legal+name not in binary.namelist():raise ValueError('Missing bundled license/source notice: '+name)
            if binary.read(legal+product+'-LICENSE.txt')!=source.read('LICENSE'):raise ValueError('License differs from source')
            if binary.read(legal+'JUCE/LICENSE.md')!=source.read('third_party/JUCE/LICENSE.md'):raise ValueError('JUCE license differs')
            if assets[prefix+'-Source.zip']['browser_download_url'].encode() not in binary.read(legal+'Source-Reference.txt'):raise ValueError('Corresponding source reference missing')
        native=binary.read(f'{product}.vst3/Contents/x86_64-win/{product}.vst3')
        expected_dll=info.get('windows_plugin_sha256',info.get('plugin_sha256'))
        if sha(native)!=expected_dll:raise ValueError('Published native DLL differs from validated Windows build')
        if 'tools/release_config.json' in source.namelist():
            cfg=json.loads(source.read('tools/release_config.json'))
            for name,digest in cfg['release_inputs'].items():
                raw=source.read(name)
                if pathlib.Path(name).suffix.lower() not in {'.png','.ttf','.bin','.f32','.f64','.wav','.flac','.zip'}:raw=raw.replace(b'\r\n',b'\n')
                if sha(raw)!=digest:raise ValueError('Corresponding source mismatch: '+name)
    image=data[prefix+'-100.png'];width,height=struct.unpack_from('>II',image,16)
    if image[:8]!=b'\x89PNG\r\n\x1a\n' or width!=660:raise ValueError('Actual standard editor PNG missing')
    return {'product':product,'repository':repo,'version':tag,'release_url':release['html_url'],'release_commit':commit,
        'published_at':release['published_at'],'validation_run':run_url,
        'windows':assets[prefix+'-Windows-x64-VST3.zip']['browser_download_url'],
        'source':assets[prefix+'-Source.zip']['browser_download_url'],'checksums':assets['SHA256SUMS.txt']['browser_download_url'],
        'screenshot':assets[prefix+'-100.png']['browser_download_url'],'screenshot_width':width,'screenshot_height':height,
        'windows_sha256':checks[prefix+'-Windows-x64-VST3.zip'],'source_sha256':checks[prefix+'-Source.zip'],
        'verification':'public download SHA256 and GitHub digest, ZIP CRC, AMD64 VST3 identity, complete source/JUCE/licenses, unchanged native DLL, exact tested tag and completed native/sanitizer jobs'}

def article(record,number,subtitle,description):
    e=lambda value:html.escape(str(value),quote=True)
    product=record['product'];repo=record['repository']
    return (f'<article class="plugin" data-live-product="{e(product)}"><div class="visual">'
        f'<a class="screenshot-link" href="{e(record["screenshot"])}" target="_blank" rel="noopener noreferrer" aria-label="{e(product)} Screenshot öffnen">'
        f'<img loading="lazy" src="{e(record["screenshot"])}" alt="{e(product)} {e(record["version"])} – tatsächlicher Plugin-Editor" width="{record["screenshot_width"]}" height="{record["screenshot_height"]}"></a></div>'
        f'<div class="info"><span class="num">{number:02d} / LIVE SERIES</span><h3>{e(product)}</h3><p class="subtitle">{e(subtitle)}</p><p class="desc">{e(description)}</p>'
        f'<div class="buttons"><a class="btn primary" href="{e(record["windows"])}" data-release-repo="{e(repo)}">↓ Herunterladen</a>'
        f'<a class="btn secondary" href="{e(record["source"])}" data-source-repo="{e(repo)}">Quellcode</a>'
        f'<a class="btn secondary" href="{e(record["checksums"])}" data-checksums-repo="{e(repo)}">Prüfsummen</a>'
        f'<span class="version">Aktuelle Version<strong data-version-of="{e(repo)}">{e(record["version"])}</strong></span></div></div></article>')

def section(records):
    if [r['product'] for r in records]!=[p[0] for p in PRODUCTS]:raise ValueError('Exactly four ordered LIVE SERIES products required')
    cards='\n'.join(article(record,i,subtitle,description) for i,(record,(_,subtitle,description)) in enumerate(zip(records,PRODUCTS),1))
    return (START+'\n<section class="live-series" id="live-series" aria-labelledby="live-series-title">'
        '<div class="section-heading"><h2 id="live-series-title">Live-Series – Zero-Latency-Plugins</h2><span>Windows VST3 · 0 Samples</span></div>'
        '<p class="live-series-intro">'+INTRO+'</p><div class="plugins">\n'+cards+'\n</div></section>\n'+END)

def update_index(text,records):
    text=text.replace('src="assets/plugin-releases.js"','src="assets/plugin-releases.js?v=live-series-2"')
    block=section(records)
    if START in text:
        if text.count(START)!=1 or text.count(END)!=1:raise ValueError('Ambiguous LIVE SERIES block')
        return text[:text.index(START)]+block+text[text.index(END)+len(END):]
    marker='<!-- AUDIO-DRAMA-CARDS-END --></div>'
    if text.count(marker)!=1:raise ValueError('Audio drama boundary missing')
    return text.replace(marker,marker+'\n'+block+'\n',1)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--index',type=pathlib.Path,default=pathlib.Path('index.html'))
    parser.add_argument('--manifest',type=pathlib.Path,default=pathlib.Path('assets/live-series.json'))
    parser.add_argument('--cache',type=pathlib.Path,required=True);parser.add_argument('--tag');parser.add_argument('--product-tag',action='append',default=[]);args=parser.parse_args()
    # All downloads and native records are verified before either website file changes.
    tags=selected_tags(args.manifest,args.tag,args.product_tag)
    records=[verified_product(product,tags[product],args.cache) for product,_,_ in PRODUCTS]
    result=update_index(args.index.read_text(encoding='utf-8'),records)
    args.manifest.parent.mkdir(parents=True,exist_ok=True)
    args.manifest.write_text(json.dumps({'group':'live','bundle_members':False,'products':records},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    args.index.write_text(result,encoding='utf-8')
    print('PASS four published, natively validated public releases and complete downloads; LIVE SERIES section generated')

if __name__=='__main__':main()
