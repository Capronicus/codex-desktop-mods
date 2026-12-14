"""Destructive paths in this suite target disposable, synthetic cache copies only."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import runtime_cache as cache
import maintenance
import server


@unittest.skipUnless(sys.platform.startswith('linux'), 'Linux launcher fixtures')
class Cache(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.system = self.root / 'stock'
        self.copies = self.root / 'copies'
        self.names = [f'runtime-{n:016x}-tmpabcd1234' for n in range(5)] + ['runtime-1234567890abcdef']
        for name in self.names:
            folder = self.copies / name
            (folder / 'resources').mkdir(parents=True)
            (folder / 'ChatGPT').write_bytes(b'exe')
            (folder / 'resources/app.asar').write_bytes(b'archive')
            meta = Path('resources/linux-package-metadata.json')
            (folder / meta).symlink_to(self.system / meta)

    def rows(self, busy):
        return cache.inspect_cache(self.copies, self.names[0], self.names[1], busy, self.system)

    def test_do_not_touch_unrelated_legacy_or_busy_files(self):
        protected = self.copies / self.names[3] / 'unexpected'
        protected.touch()
        linked = self.copies / self.names[4] / 'resources/app.asar'
        linked.unlink()
        linked.symlink_to(protected)
        self.assertIsNone(cache.preview(self.rows(None))['review'])
        rows = self.rows({self.names[2]})
        plan = cache.preview(rows)
        self.assertEqual(plan['reclaimable'], 10)
        with self.assertRaises(ValueError):
            cache.clean(self.copies, self.rows({self.names[2], self.names[5]}), plan['review'])
        self.assertEqual(cache.clean(self.copies, self.rows({self.names[2]}), plan['review']), 1)
        self.assertEqual(sorted(p.name for p in self.copies.iterdir()), self.names[:5])
        self.assertTrue(protected.is_file())
        with self.assertRaises(ValueError):
            cache.clean(self.copies, self.rows(set()), plan['review'])

    def test_hidden_process_paths(self):
        proc = self.root / 'proc'
        for pid,name in [('1','systemd'),('2','chatgpt'),('3','unrelated')]:
            (proc / pid).mkdir(parents=True)
            (proc / pid / 'comm').write_text(name)
        (proc / '2/cmdline').write_bytes(os.fsencode(self.copies / self.names[2] / 'ChatGPT') + b'\\0')
        with patch.object(Path, 'readlink', side_effect=PermissionError()):
            self.assertEqual(cache.linux_busy(self.copies, proc), {self.names[2]})
            (proc / '2/cmdline').write_bytes(b'unknown')
            self.assertIsNone(cache.linux_busy(self.copies, proc))
            (proc / '1/comm').write_text('codex')
            self.assertIsNone(cache.linux_busy(self.copies, proc))


class Panel(unittest.TestCase):
    def test_comparison_explains_renames_without_accepting_them(self):
        from types import SimpleNamespace
        def file(digest):
            return {'integrity': {'hash': digest}}
        assets = {'new': file('same'), 'copy': file('double'), 'duplicate': file('double'), 'edited': file('edit')}
        files = {'webview': {'files': {'assets': {'files': assets}}},
                 '.vite': {'files': {'build': {'files': {}}}}}
        archive = SimpleNamespace(tree={'files': files}, archives=[1, 2], header_digest='new')
        profile = {'files': {'old': 'same', 'prior': 'double', 'edited': 'original', 'gone': 'none'},
                   'origin': 'fixture', 'requirements': {'bridge': ['old']}}
        with patch.object(maintenance, 'read', side_effect=lambda p: profile if p.name=='renderer-1117-inputs.json' else {}):
            report = maintenance.comparison(archive)
        self.assertFalse(report['exact'])
        self.assertEqual(report['layout'], 'split')
        self.assertEqual(report['changed'], 4)
        self.assertEqual([entry['state'] for entry in report['examples']],
                         ['renamed', 'multiple matches', 'changed', 'missing'])
        self.assertEqual(report['examples'][0]['matches'], ['new'])
        self.assertEqual(report['examples'][0]['groups'], ['bridge'])

    def test_resource_and_validation(self):
        tools = server.dispatch('tools/list', {})['tools']
        item = next(t for t in tools if t['name']=='open_mod_maintenance')
        uri = item['_meta']['ui']['resourceUri']
        content = server.dispatch('resources/read', {'uri':uri})['contents'][0]
        self.assertIn('Desktop maintenance', content['text'])
        self.assertEqual(content['mimeType'], maintenance.MIME)
        for args in ({}, {'path':'/'}, {'review':12}):
            with self.assertRaises(server.RpcError):
                server.dispatch('tools/call', {'name':'clean_unused_mod_copies','arguments':args})


if __name__ == '__main__':
    unittest.main()
