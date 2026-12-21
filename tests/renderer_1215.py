"""Validate the Linux and Windows 26.1215 split renderers on the installed desktop."""
import sys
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
        variant, _ = previous.profile.SPLIT_BUILDS[self.digest]
        paths = previous.profile.split_inputs(previous.ROOT, variant).get('paths', {})
        metrics_path = 'async/' + renderer_1215_activity.METRICS
        metrics = patched[id(directory[paths.get(metrics_path, metrics_path).split('/')[-1]])]
        self.assertIn(b'desktopWindow.openLink', metrics)
        self.assertIn(b'function cscGetActivity(', metrics)


@unittest.skipUnless(sys.platform == 'win32', 'Requires the Windows Store build')
class InstalledWindowsRenderer(InstalledRenderer):
    digest = previous.profile.WINDOWS_1215_HEADER_DIGEST
    build = 'Microsoft Store Codex 26.1215.5372.0'

    def open_archive(self):
        import windows_mods
        package = windows_mods.package()
        if not package or package[1] != '26.1215.5372.0':
            self.skipTest('This fixture targets ' + self.build)
        archive = previous.Archive(package[0] / windows_mods.ASAR)
        self.addCleanup(archive.close)
        self.assertEqual(archive.header_digest, self.digest)
        return archive

    def test_windows_maintenance_recognises_every_input(self):
        import maintenance
        diagnostic = maintenance.comparison(self.open_archive())
        self.assertEqual(diagnostic['profile'], self.build)
        self.assertTrue(diagnostic['exact'])
        self.assertEqual(diagnostic['changed'], 0, diagnostic)


if __name__ == '__main__':
    unittest.main()
