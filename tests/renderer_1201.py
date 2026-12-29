"""Verify the 26.1201 Linux adapters against the locally installed desktop.

No desktop source or personal profile is copied into the repository. On other
builds this test skips; feature_compatibility.py exercises the synthetic guards.
"""
import hashlib
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.catalogue_report import Archive
import renderer_1117 as profile
import renderer_1201_rows


class InstalledRenderer(unittest.TestCase):
    digest = profile.LINUX_1201_HEADER_DIGEST
    build = 'Linux desktop 26.1201.41126'
    adapters = 'renderer_1201_*.py'
    rows = renderer_1201_rows
    isolated_input = None

    def open_archive(self):
        location = Path('/usr/lib/chatgpt/resources/app.asar')
        if not location.is_file():
            self.skipTest('No Linux desktop archive')
        archive = Archive(location)
        self.addCleanup(archive.close)
        if archive.header_digest != self.digest:
            self.skipTest('This fixture targets ' + self.build)
        return archive

    def test_reviewed_hooks_and_native_module_references(self):
        archive = self.open_archive()
        report, edits = profile.plan(archive.tree, archive.read, ROOT, archive.header_digest)
        self.assertEqual(report['state'], 'ready', report)
        self.assertEqual(report['profile'], self.build)
        self.assertTrue(all(row['state'] == 'ready' for row in report['features']))
        # A matching text anchor alone cannot prove that an imported module still
        # exists: qmMi disappeared in this update while the row hook still fit.
        assets = archive.tree['files']['webview']['files']['assets']['files']
        factories = set()
        pattern = rb'(?:[,{])(?:"([\w$+/]+)"|([\w$]+))(?::\(function)?\([\w$,]*\)\{'
        for entries in (assets, assets['async']['files']):
            for name, entry in entries.items():
                if name.endswith('.js') and 'offset' in entry:
                    factories.update(a or b for a,b in re.findall(pattern, archive.read(entry)))
        for path in ROOT.glob(self.adapters):
            for module in re.findall(rb'n\("([\w$+/]+)"\)', path.read_bytes()):
                self.assertIn(module, factories, f'{path.name} imports a missing module')
        node = shutil.which('node')
        self.assertIsNotNone(node, 'Node is required to validate generated renderer syntax')
        with tempfile.TemporaryDirectory() as tmp:
            for index, (entry, content) in enumerate(edits):
                path = Path(tmp) / f'chunk-{index}.mjs'
                path.write_bytes(content)
                result = subprocess.run([node, '--check', str(path)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertGreater(len(edits), 5)

    def test_changed_inputs_cannot_reuse_the_reviewed_build(self):
        archive = self.open_archive()
        directory = archive.tree['files']['webview']['files']['assets']['files']['async']['files']
        entry = directory[self.isolated_input or self.rows.ROW]
        changed = archive.read(entry) + b' /* changed input */'
        entry['integrity']['hash'] = hashlib.sha256(changed).hexdigest()
        report, edits = profile.plan(archive.tree, lambda e: changed if e is entry else archive.read(e), ROOT, archive.header_digest)
        features = {f['id']: f for f in report['features']}
        self.assertEqual(report['state'], 'partial')
        self.assertEqual(features['sidebar_rows']['state'], 'unsupported')
        self.assertIn('Changed reviewed file', features['sidebar_rows']['reason'])
        self.assertEqual(features['pet_dock']['state'], 'ready')
        self.assertFalse(any(e is entry for e, content in edits))
        report, edits = profile.plan(archive.tree, archive.read, ROOT, 'unreviewed split build')
        self.assertEqual(report['state'], 'unsupported')


if __name__ == '__main__':
    unittest.main()
