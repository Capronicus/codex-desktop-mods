"""Exercise the merged Linux 26.1218 renderer with the installed archives."""
import hashlib
import unittest

import renderer_1201 as previous
import maintenance
import renderer_1218_rows


class InstalledRenderer(previous.InstalledRenderer):
    digest = previous.profile.LINUX_1218_HEADER_DIGEST
    build = 'Linux desktop 26.1218.102019'
    adapters = 'renderer_1218_*.py'
    rows = renderer_1218_rows
    # The row itself now shares the bridge. Only the entries can fail in isolation.
    isolated_input = rows.ENTRIES

    def test_shared_renderer_keeps_all_edits(self):
        archive = self.open_archive()
        summary = maintenance.comparison(archive)
        self.assertEqual(summary['profile'], self.build)
        self.assertTrue(summary['exact'])
        self.assertEqual(summary['changed'], 0)
        report, edits = previous.profile.plan(archive.tree, archive.read, previous.ROOT, self.digest)
        self.assertEqual(len(report['features']), 27)
        directory = archive.tree['files']['webview']['files']['assets']['files']['async']['files']
        patched = {id(entry): content for entry, content in edits}
        self.assertEqual(len(patched), len(edits))
        shared = patched[id(directory[self.rows.ROW])]
        for marker in (b'function useSidebarColours(', b'data-csc-chat-label', b'csc.moveItems(',
                       b'window.localChatDetails?.onOpenLink(', b'function cscGetActivity(',
                       b'cscActivity().useSections('):
            self.assertEqual(shared.count(marker), 1, marker)
        entries = patched[id(directory[self.rows.ENTRIES])]
        self.assertIn(b'"data-csc-fork-parent"', entries)
        self.assertIn(b'cscActivity().useRows(', entries)
        sidebar = patched[id(directory[self.rows.SIDEBAR])]
        self.assertEqual(sidebar.count(b'cscActivity().useRows('), 2)
        self.assertIn(b'cscSectionPortal', sidebar)
        self.assertIn(b'cscUseNativePet', sidebar)

    def test_changed_shared_renderer_disables_bridge(self):
        archive = self.open_archive()
        entry = archive.tree['files']['webview']['files']['assets']['files']['async']['files'][self.rows.ROW]
        changed = archive.read(entry) + b' /* changed */'
        entry['integrity']['hash'] = hashlib.sha256(changed).hexdigest()
        report, edits = previous.profile.plan(archive.tree, lambda e: changed if e is entry else archive.read(e),
                                              previous.ROOT, self.digest)
        self.assertEqual(report['state'], 'unsupported')
        self.assertEqual(edits, [])


if __name__ == '__main__':
    unittest.main()
