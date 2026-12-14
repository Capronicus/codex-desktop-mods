"""Inspect per-user desktop runtimes. Only remove verified, unused copies."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat

LINUX_NAME = re.compile(r'runtime-[0-9a-f]{16}(?:-tmp[0-9a-z_]{8})?')


def linux_busy(cache, proc=Path('/proc')):
    """Return runtime names, or None when a desktop process cannot be located."""
    busy = set()
    cache = cache.resolve()
    try:
        # A partial process namespace cannot prove a host runtime idle.
        if (proc / '1/comm').read_text().strip().casefold() not in ('init', 'systemd'):
            return None
        for pid in proc.iterdir():
            if not pid.name.isdecimal():
                continue
            try:
                if pid.stat().st_uid != os.getuid():
                    continue
                try:
                    path = (pid / 'exe').readlink()
                except PermissionError:
                    name = (pid / 'comm').read_text().strip().casefold()
                    if not name.startswith(('chatgpt', 'codex', 'electron')):
                        continue
                    with (pid / 'cmdline').open('rb') as stream:
                        first = stream.read(4096).split(b'\0', 1)[0]
                    if not first.startswith(b'/'):
                        return None
                    path = Path(os.fsdecode(first))
                if cache in path.parents:
                    busy.add(path.relative_to(cache).parts[0])
            except (FileNotFoundError, ProcessLookupError):
                continue
    except (OSError, UnicodeError):
        return None
    return busy


def ordinary(path, kind):
    info = path.lstat()
    return (kind(info.st_mode) and not getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
            and (os.name == 'nt' or info.st_uid == os.getuid()))


def linux_layout(path, system):
    # Older builds had no manifest, but all launchers link to stock metadata.
    if not LINUX_NAME.fullmatch(path.name) or not ordinary(path, stat.S_ISDIR):
        return False
    resources = path / 'resources'
    if not ordinary(resources, stat.S_ISDIR):
        return False
    meta = resources / 'linux-package-metadata.json'
    if not meta.is_symlink() or meta.readlink() != system / 'resources' / meta.name:
        return False
    if not all(ordinary(item, stat.S_ISREG) for item in (path / 'ChatGPT', resources / 'app.asar')):
        return False
    for item in path.iterdir():
        if item.is_symlink() or item.name in ('ChatGPT', 'resources'):
            continue
        if item.name != 'extensions' or not ordinary(item, stat.S_ISDIR) or any(item.iterdir()):
            return False
    return all(item.is_symlink() or (item.name in ('app.asar', 'webview.asar', 'codex-mod-build.json')
               and ordinary(item, stat.S_ISREG)) for item in resources.iterdir())


def windows_layout(path):
    if not re.fullmatch('[a-f0-9]{64}', path.name) or not ordinary(path, stat.S_ISDIR):
        return False
    return (ordinary(path / 'resources', stat.S_ISDIR)
            and all(ordinary(path / name, stat.S_ISREG) for name in
                    ('ChatGPT.exe', 'resources/app.asar', 'resources/codex-mod-build.json', '.complete'))
            and (path / '.complete').read_text(encoding='ascii') == path.name)


def disk_usage(path):
    total = 0
    for item in path.iterdir():
        info = item.lstat()
        if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            continue
        if stat.S_ISDIR(info.st_mode):
            total += disk_usage(item)
        elif stat.S_ISREG(info.st_mode):
            total += info.st_size
    return total


def inspect_cache(cache, current, previous, busy, system=None, measure=True):
    """Call under the launch lock when deleting. Missing state disables removal."""
    rows = []
    if not cache.is_dir() or not ordinary(cache, stat.S_ISDIR):
        return rows
    windows = system is None
    pattern = re.compile('[a-f0-9]{64}') if windows else LINUX_NAME
    known = False
    if isinstance(current, str) and pattern.fullmatch(current):
        try:
            active = cache / current
            known = windows_layout(active) if windows else linux_layout(active, system)
        except (OSError, UnicodeError):
            pass
    for path in sorted(cache.iterdir()):
        if not pattern.fullmatch(path.name):
            continue
        try:
            if not ordinary(path, stat.S_ISDIR):
                continue
            info = path.stat()
            verified = windows_layout(path) if windows else linux_layout(path, system)
            size = disk_usage(path) if measure else 0
            build = None
            if measure and verified:
                try:
                    manifest = path / 'resources/codex-mod-build.json'
                    if ordinary(manifest, stat.S_ISREG) and manifest.stat().st_size < 1024 * 1024:
                        doc = json.loads(manifest.read_text(encoding='utf-8'))
                        if isinstance(doc, dict) and isinstance(doc.get('version'), str):
                            build = doc['version'][:32]
                except (ValueError, OSError):
                    pass
        except (OSError, UnicodeError):
            continue
        reason = ('current' if current == path.name else 'previous' if previous == path.name
                  else 'unverified' if not verified else 'unknown' if busy is None or not known
                  else 'running' if path.name in busy else 'unused')
        rows.append(dict(name=path.name, version=build, reason=reason, bytes=size, modified=int(info.st_mtime),
                         identity=f'{info.st_dev}-{info.st_ino}-{info.st_mtime_ns}'))
    # Older installations did not explicitly record their previous build.
    if not any(row['reason'] == 'previous' for row in rows):
        fallback = max((row for row in rows if row['reason'] == 'unused'),
                       key=lambda row: row['modified'], default=None)
        if fallback:
            fallback['reason'] = 'previous'
    return rows


def preview(rows):
    unused = [r for r in rows if r['reason'] == 'unused']
    return {'copies': rows, 'total': sum(r['bytes'] for r in rows),
            'reclaimable': sum(r['bytes'] for r in unused),
            'review': hashlib.sha256(json.dumps(unused, sort_keys=True).encode()).hexdigest() if unused else None}


def clean(cache, rows, review):
    """Never accept a path from the UI. Recheck the snapshot while holding the launch lock."""
    if not review or review != preview(rows)['review']:
        raise ValueError('The cache changed. Refresh and review the unused copies again.')
    removed = 0
    for row in rows:
        if row['reason'] == 'unused':
            path = cache / row['name']
            info = path.lstat()
            if not ordinary(path, stat.S_ISDIR) or row['identity'] != f'{info.st_dev}-{info.st_ino}-{info.st_mtime_ns}':
                raise ValueError('A cached copy changed. Refresh before continuing.')
            shutil.rmtree(path)
            removed += 1
    return removed
