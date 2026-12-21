"""Validate the Linux 26.1215 split renderer against the installed desktop."""
import unittest

import renderer_1201 as previous
import renderer_1215_rows
import renderer_1215_activity


class InstalledRenderer(previous.InstalledRenderer):
    digest = previous.profile.LINUX_1215_HEADER_DIGEST
    build = 'Linux desktop 26.1215.41732'
    adapters = 'renderer_1215_*.py'
    rows = renderer_1215_rows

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
        metrics = patched[id(directory[renderer_1215_activity.METRICS])]
        self.assertIn(b'desktopWindow.openLink', metrics)
        self.assertIn(b'function cscGetActivity(', metrics)


if __name__ == '__main__':
    unittest.main()
