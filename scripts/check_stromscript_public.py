#!/usr/bin/env python3
"""Read-only HTTPS verification of the released homepage and STROMSCRIPT identity."""
import argparse
import json
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.request import Request, urlopen


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def rendered(source):
    parser = Text()
    parser.feed(source)
    return ' '.join(' '.join(parser.parts).split())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--version', default='1.8.2')
    parser.add_argument('--output', default='public-check/stromscript.json')
    args = parser.parse_args()
    if not re.fullmatch(r'[0-9a-f]{40}', args.commit):
        parser.error('An exact published program commit is required.')
    if not re.fullmatch(r'\d+\.\d+(?:\.\d+)?', args.version):
        parser.error('Invalid product version.')
    report = {'expectedCommit': args.commit, 'version': args.version, 'checks': []}

    def fetch(path):
        url = 'https://larseickstaedt.de/' + path + '?stromscript-check=' + args.commit
        with urlopen(Request(url, headers={'Cache-Control': 'no-cache', 'User-Agent': 'STROMSCRIPT-public-acceptance'}), timeout=30) as response:
            if response.status != 200 or not response.url.startswith('https://larseickstaedt.de/'):
                raise RuntimeError('Unexpected public response: ' + path)
            raw = response.read(4 * 1024 * 1024 + 1)
            if len(raw) > 4 * 1024 * 1024:
                raise RuntimeError('Unexpectedly large public response: ' + path)
            report['checks'].append({'path': '/' + path, 'status': response.status})
            return raw.decode('utf-8-sig')

    try:
        homepage = fetch('')
        match = re.search(r'<section\b[^>]*\bid="stromscript"[^>]*>(.*?)</section>', homepage, re.S)
        if not match or not re.search(r'Version\s+' + re.escape(args.version) + r'(?!\d|\.\d)(?:\.|\s|$)', rendered(match.group(1))):
            raise RuntimeError('Homepage STROMSCRIPT version is missing or outdated.')
        product = rendered(fetch('stromscript.html'))
        if not re.search(r'Version\s+' + re.escape(args.version) + r'(?!\d|\.\d)(?:\.|\s|$)', product) or 'The Archives 1.0.0' not in product:
            raise RuntimeError('Product page version or Archives description is missing.')
        info = json.loads(fetch('Stromscript/build-info.json'))
        if info.get('sourceCommit') != args.commit or info.get('productVersion') != 'V' + args.version or info.get('channel') != 'stable':
            raise RuntimeError('Public app identity does not match the delivered program.')
        report['program'] = info
        report['passed'] = True
    except Exception as error:
        report['passed'] = False
        report['error'] = str(error)
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not report['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
