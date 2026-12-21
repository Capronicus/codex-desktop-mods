"""Exercise archive ownership, integrity, source protection and split-build invalidation."""
from contextlib import nullcontext
import hashlib
import importlib
import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from asar import Archive
mod = importlib.import_module('sidebar-colours')


def fixture(path, entries):
    tree = {'files': {}}
    payload = b''
    for name, value in entries.items():
        folder = tree
        parts = name.split('/')
        for part in parts[:-1]:
            folder = folder['files'].setdefault(part, {'files': {}})
        folder['files'][parts[-1]] = {'offset': str(len(payload)), 'size': len(value), 'integrity': {
            'algorithm': 'SHA256', 'hash': hashlib.sha256(value).hexdigest(), 'blockSize': 4,
            'blocks': [hashlib.sha256(value[i:i + 4]).hexdigest() for i in range(0, len(value), 4)]}}
        payload += value
    encoded = json.dumps(tree, separators=(',', ':')).encode()
    size = (4 + len(encoded) + 3) & ~3
    path.write_bytes(struct.pack('<IIII', 4, size + 4, size, len(encoded)) + encoded
                     + bytes(size - 4 - len(encoded)) + payload)


class SplitArchives(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.app = self.root / 'app.asar'
        self.web = self.root / 'webview.asar'
        self.out = self.root / 'patched'
        self.out.mkdir()
        fixture(self.app, {'package.json': b'package', '.vite/build/preload.js': b'preload'})
        fixture(self.web, {'webview/assets/chunk.js': b'renderer', 'webview/index.html': b'index'})

    def test_patches_stay_in_their_own_archive_and_sources_are_unchanged(self):
        original = [p.read_bytes() for p in (self.app, self.web)]
        with Archive(self.app) as app:
            preload = app.tree['files']['.vite']['files']['build']['files']['preload.js']
            renderer = app.tree['files']['webview']['files']['assets']['files']['chunk.js']
            self.assertEqual(app.read(preload), b'preload')
            self.assertEqual(app.read(renderer), b'renderer')
            app.write(self.out / 'app.asar', [(preload, b'new preload'), (renderer, b'new renderer')])
        with Archive(self.out / 'app.asar') as patched:
            self.assertNotIn('webview', patched.archives[0].tree['files'])
            self.assertNotIn('.vite', patched.archives[1].tree['files'])
            for owner in patched.archives:
                for entry in self.leaves(owner.tree):
                    value = owner.read(entry)
                    self.assertEqual(hashlib.sha256(value).hexdigest(), entry['integrity']['hash'])
                    self.assertEqual([hashlib.sha256(value[i:i + 4]).hexdigest()
                                      for i in range(0, len(value), 4)], entry['integrity']['blocks'])
            self.assertEqual(patched.read(patched.tree['files']['webview']['files']['index.html']), b'index')
        self.assertEqual(original, [p.read_bytes() for p in (self.app, self.web)])

    def leaves(self, node):
        if 'files' in node:
            for child in node['files'].values():
                yield from self.leaves(child)
        else:
            yield node

    def test_compiled_cache_is_removed_only_for_modified_code(self):
        boot = '.vite/build/early-bootstrap.js'
        other = '.vite/build/worker.js'
        cache = '.owl-cjs-cache'
        index = {key: hashlib.sha256(key.encode()).hexdigest() for key in (boot, other)}
        fixture(self.app, {'.owl-cjs-cache.json': json.dumps(index).encode(),
                           boot: b'bootstrap', other: b'worker',
                           boot + cache: boot.encode(), other + cache: other.encode()})
        original = self.app.read_bytes()
        with Archive(self.app) as app:
            scripts = app.tree['files']['.vite']['files']['build']['files']
            app.write(self.out / 'app.asar', [(scripts['early-bootstrap.js'], b'new bootstrap')])
        self.assertEqual(self.app.read_bytes(), original)
        with Archive(self.out / 'app.asar') as patched:
            files = patched.tree['files']
            scripts = files['.vite']['files']['build']['files']
            self.assertEqual(json.loads(patched.read(files['.owl-cjs-cache.json'])), {other: index[other]})
            self.assertNotIn('early-bootstrap.js' + cache, scripts)
            self.assertEqual(patched.read(scripts['worker.js' + cache]), other.encode())

    def test_monolithic_archives_keep_the_original_header_identity(self):
        fixture(self.app, {'package.json': b'package', 'webview/assets/chunk.js': b'inline'})
        with Archive(self.app) as app:
            self.assertEqual(len(app.archives), 1)
            self.assertEqual(app.header_digest, hashlib.sha256(app.archives[0].header).hexdigest())
            app.write(self.out / 'app.asar', [])
        self.assertFalse((self.out / 'webview.asar').exists())

    def test_destination_symlinks_and_in_place_writes_are_rejected(self):
        link = self.out / 'webview.asar'
        guard = nullcontext()
        try:
            link.symlink_to(self.web)
        except OSError as exc:
            if getattr(exc, 'winerror', None) != 1314:
                raise
            # Windows may restrict symlink creation to privileged accounts.
            guard = patch.object(Path, 'is_symlink', lambda path: path == link)
        with Archive(self.app) as app:
            with guard, self.assertRaisesRegex(ValueError, 'separate regular file'):
                app.write(self.out / 'app.asar', [])
            with self.assertRaisesRegex(ValueError, 'separate regular file'):
                app.write(self.app, [])
        self.assertFalse((self.out / 'app.asar').exists())

    def test_staging_failure_leaves_existing_outputs_untouched(self):
        target = self.out / 'app.asar'
        target.write_bytes(b'previous app')
        (self.out / 'webview.asar').write_bytes(b'previous renderer')
        with Archive(self.app) as app, patch.object(app.archives[1], 'write', side_effect=OSError('disk full')):
            with self.assertRaisesRegex(OSError, 'disk full'):
                app.write(target, [])
        self.assertEqual(target.read_bytes(), b'previous app')
        self.assertEqual((self.out / 'webview.asar').read_bytes(), b'previous renderer')

    def test_webview_changes_invalidate_both_profile_and_runtime(self):
        with Archive(self.app) as app:
            original = app.header_digest
        system = self.root / 'system'
        (system / 'resources').mkdir(parents=True)
        (system / 'ChatGPT').write_bytes(b'executable')
        (system / 'resources/linux-package-metadata.json').write_text('{}')
        with patch.object(mod, 'SYSTEM', system), patch.object(mod, 'ARCHIVE', self.app):
            before = mod.signature()
            fixture(self.web, {'webview/assets/chunk.js': b'changed renderer'})
            self.assertNotEqual(before, mod.signature())
        with Archive(self.app) as app:
            self.assertNotEqual(original, app.header_digest)


if __name__ == '__main__':
    unittest.main()
