"""Read public HTML only; never submits forms or generates GA4 collection requests."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]

def inspect(file):
    relative = file.relative_to(ROOT).as_posix()
    route = '/' if relative == 'index.html' else '/' + relative
    if relative.endswith('/index.html'):
        route = '/' + relative.removesuffix('index.html')
    url = 'https://mcmillantendering.com.au' + route
    try:
        try:
            response = urlopen(Request(url, headers={'User-Agent': 'McMillan-Analytics-Audit/1.0'}), timeout=15)
        except HTTPError as error:
            response = error
        with response:
            html = response.read().decode('utf-8-sig')
            status = response.status
        original = subprocess.check_output(['git', 'show', 'HEAD:' + relative], cwd=ROOT).decode('utf-8-sig')
        return {'path': route, 'status': status,
                'matches_original_source': html.strip().replace('\r\n', '\n') == original.strip().replace('\r\n', '\n'),
                'google_loaders': len(re.findall(r'googletagmanager\.com/gtag/js', html)),
                'ga_config_ids': re.findall(r"gtag\(['\"]config['\"],\s*['\"](G-[A-Z0-9]+)", html),
                'microsoft_loaders': html.count('bat.bing.net'),
                'shared_loaders': html.count('src="/assets/analytics.js"'),
                'legacy_purchase_click': 'manual_event_PURCHASE' in html}
    except Exception as error:
        return {'path': route, 'error': str(error)}

files = [file for file in ROOT.rglob('*.html')
         if not any(part in {'big-phils', 'node_modules', 'tmp', 'docs'} for part in file.relative_to(ROOT).parts)]
with ThreadPoolExecutor(max_workers=5) as pool:
    result = list(pool.map(inspect, sorted(files)))
destination = ROOT / 'tmp' / 'analytics-live-audit.json'
destination.parent.mkdir(exist_ok=True)
destination.write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
for row in result:
    print(json.dumps(row))
