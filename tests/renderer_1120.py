"""Verify the 26.1120 Linux adapters against the locally installed desktop.

No desktop source or personal profile is copied into the repository. On other
builds this test skips; feature_compatibility.py exercises the synthetic guards.
"""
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


class InstalledRenderer(unittest.TestCase):
    def test_reviewed_hooks_and_native_module_references(self):
        location = Path('/usr/lib/chatgpt/resources/app.asar')
        if not location.is_file():
            self.skipTest('No Linux desktop archive')
        archive = Archive(location)
        self.addCleanup(archive.close)
        if archive.header_digest != profile.LINUX_1120_HEADER_DIGEST:
            self.skipTest('This fixture targets Linux desktop 26.1120.50957')
        report, edits = profile.plan(archive.tree, archive.read, ROOT, archive.header_digest)
        self.assertEqual(report['state'], 'ready', report)
        self.assertEqual(report['profile'], 'Linux desktop 26.1120.50957')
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
        for path in ROOT.glob('renderer_1120_*.py'):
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


if __name__ == '__main__':
    unittest.main()
