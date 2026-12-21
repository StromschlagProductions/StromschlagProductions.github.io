import json
from pathlib import Path
import sys,tempfile,unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).parents[1]/'scripts'))
import build_bundle as bundle
import live_series_cards as live
import new_plugin_cards as cards

BUNDLE={'SpatialLab-vst','Locations-vst','Radiophone-vst','Dreamcatcher-vst','Doppelganger-vst','Gale-vst','Tumult-vst','Moves-vst'}
LIVE=['Stromclip','Stromvoice','Stromfinal','Stromspacer']

def record(product):
    base=f'https://github.com/StromschlagProductions/{product}-vst/releases/download/v1.0/{product}-v1.0-'
    return {'product':product,'repository':product+'-vst','version':'v1.0','screenshot':base+'100.png',
        'screenshot_width':660,'screenshot_height':790,'windows':base+'Windows-x64-VST3.zip',
        'source':base+'Source.zip','checksums':base.rsplit('/',1)[0]+'/SHA256SUMS.txt'}

class LiveSeriesSeparationTests(unittest.TestCase):
    def test_exact_eight_audio_drama_products_and_separate_four_live_products(self):
        config=json.loads(bundle.GROUPS_FILE.read_text())
        self.assertEqual(set(config['bundle']),BUNDLE)
        self.assertEqual(config['live'],[p+'-vst' for p in LIVE])
        groups=bundle.load_groups()
        for key,group in groups.items():
            for other,values in groups.items():
                if key!=other:self.assertFalse(group & values,(key,other))
        for product in LIVE:
            self.assertTrue(bundle.live_name(product+'-vst'))
            self.assertFalse(bundle.bundled_name(product+'-vst'))
            self.assertFalse(bundle.ungrouped_name(product+'-vst'))

    def test_real_discovery_includes_only_eight_in_bundle_and_never_drafts_live(self):
        rows=[{'name':n,'private':False,'fork':False} for n in sorted(BUNDLE|{p+'-vst' for p in LIVE}|{'Arpeggiator-vst'})]
        with patch.object(bundle,'api',return_value=rows):
            self.assertEqual({r['name'] for r in bundle.repositories()},BUNDLE)
            self.assertEqual({r['name'] for r in bundle.card_repositories()},BUNDLE|{'Arpeggiator-vst'})

    def test_automatic_cards_keep_audio_special_and_live_boundaries(self):
        page='AUDIO'+cards.PLUGINS_CLOSE+'LIVE'+live.START+live.END+'SPECIAL'+cards.SPECIAL_CLOSE
        audio=cards.insert_article(page,'Moves-vst','NEW-AUDIO')
        special=cards.insert_article(page,'Arpeggiator-vst','NEW-SPECIAL')
        self.assertLess(audio.index('NEW-AUDIO'),audio.index('LIVE'))
        self.assertGreater(special.index('NEW-SPECIAL'),special.index('SPECIAL'))
        with self.assertRaises(ValueError):cards.insert_article(page,'Stromvoice-vst','BAD')
        with patch.object(cards.subprocess,'run',side_effect=AssertionError('No network or PR for live products')):
            self.assertFalse(cards.open_pr_for('Stromfinal-vst',Path('unused.html')))

class LiveSeriesRenderingTests(unittest.TestCase):
    def test_per_product_versions_keep_other_three_products_pinned(self):
        with tempfile.TemporaryDirectory() as temp:
            manifest=Path(temp)/'live.json';manifest.write_text(json.dumps({'products':[record(p) for p in LIVE]}))
            tags=live.selected_tags(manifest,overrides=['Stromvoice=v1.1'])
            self.assertEqual(tags,{'Stromclip':'v1.0','Stromvoice':'v1.1','Stromfinal':'v1.0','Stromspacer':'v1.0'})
            records=[{**record(p),'version':tags[p]} for p in LIVE];manifest.write_text(json.dumps({'products':records}))
            self.assertEqual(live.selected_tags(manifest),tags)
            self.assertEqual(live.technical_version('v1.1'),'1.1.0')

    def test_actual_homepage_has_only_the_requested_product_order_and_bundle(self):
        root=Path(__file__).parents[1]
        manifest_path=root/'assets/live-series.json'
        if not manifest_path.exists():self.skipTest('Published release catalog is generated after all release checks')
        import re
        page=(root/'index.html').read_text()
        expected=json.loads(bundle.GROUPS_FILE.read_text())['bundle']+[p+'-vst' for p in LIVE]+['Arpeggiator-vst']
        self.assertEqual(re.findall(r'data-release-repo="([^"]+)"',page),expected)
        self.assertLess(page.index(cards.PLUGINS_CLOSE),page.index(live.START))
        self.assertLess(page.index(live.END),page.index('<h2>Spezial-Plugins</h2>'))
        self.assertEqual(page.count('id="live-series"'),1)
        self.assertIn('ALLE HÖRSPIEL-PLUGINS AUF EINMAL',page)
        self.assertNotIn('ALLE PLUGINS AUF EINMAL',page)
        self.assertIn('StromschlagProductions.github.io/releases/latest/download/Stromschlag-Audio-Plugin-Bundle.zip',page)
        manifest=json.loads(manifest_path.read_text())
        self.assertFalse(manifest['bundle_members'])
        self.assertEqual([r['product'] for r in manifest['products']],LIVE)
        for record in manifest['products']:
            for name in ['windows','screenshot']:self.assertIn(record[name],page)
            self.assertIn(f'https://github.com/{bundle.OWNER}/{record["repository"]}">Details &amp; Quellcode</a>',page)
            self.assertNotIn(record['source'],page)
            self.assertNotIn(record['checksums'],page)

    def test_order_and_complete_static_downloads_between_existing_sections(self):
        page='EXISTING-EIGHT<!-- AUDIO-DRAMA-CARDS-END --></div><div class="special">ARPEGGIATOR</div>'
        output=live.update_index(page,[record(p) for p in LIVE])
        self.assertLess(output.index('EXISTING-EIGHT'),output.index('id="live-series"'))
        self.assertLess(output.index(live.END),output.index('ARPEGGIATOR'))
        positions=[output.index('data-live-product="'+p+'"') for p in LIVE]
        self.assertEqual(positions,sorted(positions))
        self.assertIn(live.INTRO,output)
        self.assertNotIn('Warmth',output)
        self.assertNotIn('data-source-repo=',output)
        self.assertNotIn('data-checksums-repo=',output)
        self.assertEqual(output.count('>Details &amp; Quellcode</a>'),4)
        self.assertEqual(output.count('<a class="btn '),8)
        self.assertEqual(output.count('data-release-repo='),4)
        self.assertEqual(live.update_index(output,[record(p) for p in LIVE]),output)

    def test_partial_or_unpublished_series_cannot_change_website(self):
        with self.assertRaises(ValueError):live.section([record(p) for p in LIVE[:3]])
        with patch.object(live,'api',return_value={'draft':True,'prerelease':False}):
            with self.assertRaises(ValueError):live.verified_product('Stromvoice','v1.0',Path('unused-cache'))
        with tempfile.TemporaryDirectory() as temp:
            page=Path(temp)/'index.html';page.write_text('UNCHANGED');manifest=Path(temp)/'live.json'
            with patch.object(sys,'argv',['live_series_cards.py','--index',str(page),'--manifest',str(manifest),'--cache',str(Path(temp)/'cache')]),patch.object(live,'verified_product',side_effect=[record('Stromclip'),record('Stromvoice'),record('Stromfinal'),ValueError('not published')]):
                with self.assertRaises(ValueError):live.main()
            self.assertEqual(page.read_text(),'UNCHANGED');self.assertFalse(manifest.exists())

if __name__=='__main__':unittest.main()
