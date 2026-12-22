"""Read-only inventory and explicit, preview-bound desktop cache cleanup."""
from collections import defaultdict
import json
import os
from pathlib import Path
import sys
import time

import compatibility
import runtime_cache

ROOT = Path(__file__).resolve().parent
URI = 'ui://desktop-mods/maintenance.html'
MIME = 'text/html;profile=mcp-app'


def resource():
    return {'uri': URI, 'mimeType': MIME, 'text': (ROOT / 'maintenance.html').read_text(encoding='utf-8'),
            '_meta': {'openai/ui': {'availableDisplayModes': ['inline', 'fullscreen'],
                                    'preferredDisplayMode': 'fullscreen'}}}


def read(path):
    try:
        doc = json.loads(path.read_text(encoding='utf-8'))
        return doc if isinstance(doc, dict) else {}
    except (ValueError, OSError):
        return {}


def label(doc):
    return {k: doc.get(k) for k in ('version', 'build')} if doc.get('version') else None


def comparison(archive):
    """Compare header fingerprints for diagnostics only. Never feed these guesses to the patcher."""
    from renderer_1117 import HEADER_DIGEST, SPLIT_BUILDS, split_profile
    files = archive.tree['files']
    web = files['webview']['files']
    assets = web['assets']['files']
    indexed = {}
    for prefix, directory in [('', assets), ('web/', web), ('async/', assets.get('async', {}).get('files', {})),
                              ('desktop/', files['.vite']['files']['build']['files'])]:
        for name, entry in directory.items():
            if 'integrity' in entry:
                indexed[prefix + name] = entry['integrity'].get('hash')

    # Identical content under a different name can explain a missing input.
    # This never changes the reviewed path or authorises a patch.
    by_digest = defaultdict(list)
    for name, digest in indexed.items():
        if isinstance(digest, str):
            by_digest[digest].append(name)

    def inputs(build):
        return read(ROOT / f'renderer-{build}-inputs.json')

    base = inputs('1117')
    best = None
    split_builds = dict.fromkeys(build for build, _ in SPLIT_BUILDS.values())
    for build in ('1117', '1117-windows', '1120', *split_builds):
        profile = inputs(build)
        if not profile:
            continue
        if build in split_builds:
            profile = split_profile(profile, archive.header_digest)
        paths = profile.get('paths', {})
        expected = profile['files']
        requirements = profile.get('requirements', base['requirements'])
        if build == '1117-windows':
            expected = {k: v for k, v in base['files'].items() if not k.startswith('desktop/')} | expected
            requirements = {**requirements, 'bridge': profile['bridge']}
        exact = profile.get('header_sha256', HEADER_DIGEST) == archive.header_digest
        matched = sum(indexed.get(paths.get(k, k)) == value for k, value in expected.items())
        score = (exact, matched / max(len(expected), 1))
        if not best or score > best[0]:
            best = (score, profile['origin'], expected, paths, requirements)
    if not best:
        return None
    (exact, _), origin, expected, paths, requirements = best
    changes = []
    for key, digest in expected.items():
        name = paths.get(key, key)
        if indexed.get(name) == digest:
            continue
        groups = [k for k, required in requirements.items() if key in required]
        matches = sorted(by_digest.get(digest, ()))
        state = ('changed' if name in indexed else 'renamed' if len(matches) == 1
                 else 'multiple matches' if matches else 'missing')
        changes.append({'file': name, 'state': state, 'matches': matches[:3], 'groups': groups or ['renderer']})
    return {'profile': origin, 'exact': exact, 'layout': 'split' if len(archive.archives) > 1 else 'single',
            'changed': len(changes), 'checked': len(expected), 'examples': changes[:12],
            'renamed': sum(row['state'] == 'renamed' for row in changes),
            'ambiguous': sum(row['state'] == 'multiple matches' for row in changes)}


def diagnose():
    from asar import Archive
    path, _, _, _ = compatibility.installed_archive()
    with Archive(path) as archive:
        return comparison(archive)


def snapshot():
    if sys.platform == 'win32':
        import windows_mods as manager
        root = manager.data_dir()
        rows = manager.cache_entries(root)
        mod = manager.patcher
    else:
        import manager
        mod = manager.mod
        root = mod.INSTALL
        rows = mod.cache_entries()
    home = Path(os.environ.get('CODEX_HOME') or Path.home() / '.codex')
    heartbeat = read(home / 'chat-sync/running-build.json')
    at = heartbeat.get('at')
    running = label(heartbeat) if type(at) is int and 0 <= time.time() - at / 1000 <= 100 else None
    status = manager.status()
    result = {'platform': 'Windows' if sys.platform == 'win32' else 'Linux',
              'desktop': status.get('desktop_build'), 'launcher': status.get('menu_launcher'),
              'state': status.get('patch_state'), 'running': running, 'plugin': mod.build_info(),
              'prepared': label(read(root / 'build-ready.json')), 'cache': runtime_cache.preview(rows),
              'failure': status.get('reason')}
    report = status.get('compatibility') or {}
    result['features'] = [{'label': f['label'], 'state': f['state'], 'reason': f.get('reason')}
                          for f in report.get('features', [])]
    if result['state'] in ('incompatible_build', 'partial', 'needs_refresh'):
        try:
            result['comparison'] = diagnose()
        except (ValueError, KeyError, OSError):
            result['comparison'] = None
    return result


def cleanup(review):
    if sys.platform == 'win32':
        import windows_mods
        with windows_mods.locked() as root:
            return runtime_cache.clean(root / 'runtimes', windows_mods.cache_entries(root), review)
    import manager
    with manager.mod.locked():
        return runtime_cache.clean(manager.mod.CACHE, manager.mod.cache_entries(), review)


if __name__ == '__main__':
    print(json.dumps(diagnose(), indent=2))
