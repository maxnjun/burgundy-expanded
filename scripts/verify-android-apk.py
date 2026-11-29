"""Check an APK contains the static pages and current lossless runtime assets."""
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

apk = Path(sys.argv[1])
with zipfile.ZipFile(apk) as bundle:
    public = Path('public')
    runtime = json.loads(Path('src/app/runtime-assets.generated.json').read_text(encoding='utf-8'))
    runtime_paths = set(runtime.values())
    for original, asset in runtime.items():
        assert (public / original.lstrip('/')).is_file(), f'Missing original: {original}'
        assert re.fullmatch(r'/_art/[a-f0-9]{64}\.(png|webp|svg|wav)', asset), asset
    for asset in sorted(runtime_paths):
        data = bundle.read('assets/public' + asset)
        assert hashlib.sha256(data).hexdigest() == Path(asset).stem, f'Changed hashed asset: {asset}'
        assert data == (public / asset.lstrip('/')).read_bytes(), f'Unexpected runtime asset: {asset}'
    files = []
    for source in sorted(p for p in public.rglob('*') if p.is_file()):
        relative = source.relative_to(public)
        if (relative.parts[0] == '_art' or any(part in ('source', 'originals') for part in relative.parts[:-1])
                or relative.name == '_preview_sheet.png' or '/' + relative.as_posix() in runtime):
            continue
        files.append(source)
        entry = 'assets/public/' + source.relative_to('public').as_posix()
        assert bundle.read(entry) == source.read_bytes(), f'Missing or changed asset: {source}'
    for page in ('index.html', 'online/index.html', 'updates/index.html', 'monastery-gallery/index.html'):
        assert bundle.read('assets/public/' + page), f'Missing offline screen: {page}'
    config = json.loads(bundle.read('assets/capacitor.config.json'))
    assert 'url' not in config['server'], 'APK must start from bundled assets, not a remote website'
    assert config['appId'] == 'com.maxnjun.burgundyexpanded'
    assert config['server']['androidScheme'] == 'https'
    build = json.loads(bundle.read('assets/public/android-build.json'))
    assert re.fullmatch(r'[a-f0-9]{40}', build['onlineVersion']), 'Missing online compatibility SHA'
    version = json.loads(Path('mobile/version.json').read_text())
    if version.get('onlineVersion') == 'source' and version['versionCode'] == build['versionCode']:
        assert build['onlineVersion'] == build['sourceCommit'], 'Changed rules must use this source commit online'
print(json.dumps({'apk': str(apk.resolve()), 'bytes': apk.stat().st_size,
    'sha256': hashlib.file_digest(apk.open('rb'), 'sha256').hexdigest(),
    'public_assets_verified': len(files) + len(runtime_paths), 'build': build}, ensure_ascii=False, indent=2))
