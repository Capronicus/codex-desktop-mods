"""Validate the Linux 26.1215 split renderer against the installed desktop."""
import hashlib
import json
import unittest

import renderer_1201 as previous
import maintenance
import renderer_1215_rows
import renderer_1215_activity


class InstalledRenderer(previous.InstalledRenderer):
    digest = previous.profile.LINUX_1215_HEADER_DIGEST
    build = 'Linux desktop 26.1215.41732'
    adapters = 'renderer_1215_*.py'
    rows = renderer_1215_rows
    metrics = renderer_1215_activity.METRICS

    def test_shared_chunks_and_both_row_factories(self):
        archive = self.open_archive()
        report, edits = previous.profile.plan(archive.tree, archive.read, previous.ROOT, self.digest)
        self.assertEqual(len(report['features']), 27)
        directory = archive.tree['files']['webview']['files']['assets']['files']['async']['files']
        patched = {id(entry): content for entry, content in edits}
        for name in (self.rows.ROW, self.rows.SECOND_ROW):
            row = patched[id(directory[name])]
            self.assertEqual(row.count(b'function useSidebarColours('), 1)
            self.assertIn(b'data-csc-chat-label', row)
        primary = patched[id(directory[self.rows.ROW])]
        self.assertIn(b'csc.moveItems(', primary)
        self.assertIn(b'"data-csc-fork-parent"', primary)
        self.assertIn(b'cscActivity().useRows(', primary)
        metrics = patched[id(directory[self.metrics])]
        self.assertIn(b'desktopWindow.openLink', metrics)
        self.assertIn(b'function cscGetActivity(', metrics)


class RebuiltRenderer(InstalledRenderer):
    digest = previous.profile.LINUX_1215_61830_HEADER_DIGEST
    build = 'Linux desktop 26.1215.61830'
    metrics = '749749.7245df5785.js'

    def test_exact_profile_and_changed_metrics(self):
        archive = self.open_archive()
        summary = maintenance.comparison(archive)
        self.assertEqual(summary['profile'], self.build)
        self.assertTrue(summary['exact'])
        self.assertEqual(summary['changed'], 0)
        directory = archive.tree['files']['webview']['files']['assets']['files']['async']['files']
        entry = directory[self.metrics]
        changed = archive.read(entry) + b' /* changed */'
        entry['integrity']['hash'] = hashlib.sha256(changed).hexdigest()
        report, edits = previous.profile.plan(archive.tree, lambda e: changed if e is entry else archive.read(e),
                                              previous.ROOT, self.digest)
        self.assertEqual(report['state'], 'unsupported')
        self.assertEqual(edits, [])

    def test_rebuild_keeps_original_profile_intact(self):
        base = json.loads((previous.ROOT / 'renderer-1215-inputs.json').read_text())
        rebuilt = previous.profile.split_profile(base, self.digest)
        original = previous.profile.split_profile(base, InstalledRenderer.digest)
        self.assertEqual(original['origin'], InstalledRenderer.build)
        self.assertNotIn('paths', original)
        key = 'async/' + InstalledRenderer.metrics
        self.assertEqual(rebuilt['paths'][key], 'async/' + self.metrics)
        self.assertNotEqual(original['files'][key], rebuilt['files'][key])


if __name__ == '__main__':
    unittest.main()
