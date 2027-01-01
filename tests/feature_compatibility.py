"""Exercise feature guards and atomic composition without distributing desktop sources."""
from contextlib import ExitStack
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import renderer_1117 as profile
import renderer_1117_activity as activity
import renderer_1117_messages as messages
import renderer_1117_projects as projects
import renderer_1117_rows as rows


def sha(data):
    return hashlib.sha256(data).hexdigest()


class SplitDesktopProfiles(unittest.TestCase):
    def test_store_revision_uses_its_own_complete_bridge(self):
        base = json.loads((ROOT / 'renderer-1218-inputs.json').read_text(encoding='utf-8'))
        store = profile.split_profile(base, profile.WINDOWS_1218_HEADER_DIGEST)
        self.assertEqual(store['header_sha256'], profile.WINDOWS_1218_HEADER_DIGEST)
        self.assertEqual(store['origin'], 'Microsoft Store x64 26.1218.14179.0')
        bridge = set(store['requirements']['bridge'])
        self.assertEqual(bridge, {p for p in store['files'] if p.startswith('desktop/')})
        self.assertTrue({'desktop/preload.js', 'desktop/early-bootstrap.js'} <= bridge)
        self.assertNotEqual(bridge, set(base['requirements']['bridge']))
        for path in store['paths']:
            self.assertNotEqual(store['files'][path], base['files'][path])
        self.assertEqual(base['header_sha256'], profile.LINUX_1218_HEADER_DIGEST)
        self.assertIs(profile.split_profile(base, 'unknown'), base)
        self.assertNotIn('paths', base)

    def test_ambiguous_sidebar_is_rejected(self):
        from renderer_1218_rows import sidebar_binding
        linux = 'MhBV:(function(e,t,n){'
        store = 'RSO8:(function(e,t,n){'
        self.assertEqual(sidebar_binding(linux), (linux, 'vr'))
        self.assertEqual(sidebar_binding(store), (store, 'vs'))
        for source in ('', linux + store):
            with self.assertRaises(ValueError):
                sidebar_binding(source)


class FeaturePlans(unittest.TestCase):
    def setUp(self):
        self.mock = self.enterContext(ExitStack())
        self.source = Path(self.enterContext(tempfile.TemporaryDirectory()))
        folders = {'async': {}, 'desktop': {}, 'asset': {}}
        files = {}
        parts = profile.chunk_names() | activity.CHUNKS
        requirements = {
            'bridge': ['desktop/early-bootstrap.js','desktop/preload.js'],
            'store': [], 'react': [], 'loader': [], 'activity_selectors': [],
            'row_selectors': ['async/42.0000000042.js'], 'cloud_graph': [],
            'pet_art': ['codex-spritesheet-v2.0.webp'], 'pet_selectors': [], 'timeline': [],
        }
        paths = {'async/'+name for name in parts} | set().union(*requirements.values())
        for name in paths:
            raw = name.encode()
            files[name] = sha(raw)
            folder, leaf = name.split('/',1) if '/' in name else ('asset',name)
            folders[folder][leaf] = {'raw':raw, 'integrity':{'hash':sha(raw)}}
        self.tree = {'files':{'package.json':{'raw':b'{"name":"openai-codex-electron","main":".vite/build/early-bootstrap.js"}'},
                     'webview':{'files':{'assets':{'files':{**folders['asset'],'async':{'files':folders['async']}}}}},
                     '.vite':{'files':{'build':{'files':folders['desktop']}}}}}
        self.chunks = folders['async']
        (self.source/'renderer-1117-inputs.json').write_text(json.dumps(
            {'files':files,'requirements':requirements,'origin':'fixture','loader_code':{},'routing':{}}))
        for name in ('project-folders.cjs','chat-details-main.cjs','local-history-search.cjs','chat-review-tools.cjs','project-insights.cjs','saved-work-sessions.cjs','chat-details-preload.cjs'):
            (self.source/name).write_text('/* '+name+' */')
        for adapter in (activity, rows, messages):
            self.mock.enter_context(patch.object(adapter, 'patch', lambda n, text, source, pets: text+'\n'+n))
        for name in ('local_projects','linked_projects','cloud_chat_rows','cloud_menu'):
            self.mock.enter_context(patch.object(projects, name, lambda text, *args: text+'\nproject edit'))
        self.mock.enter_context(patch.object(profile, 'chat_menu', lambda text: text+'\nchat edit'))

    def run_plan(self, header='another desktop'):
        report, edited = profile.plan(self.tree, lambda component: component['raw'], self.source, header)
        self.edits = {id(entry): text for entry,text in edited}
        return report['state'], {f['id']:f for f in report['features']}

    def test_store_paths_and_bridge_require_the_reviewed_store_header(self):
        # A platform-specific chunk shares the Linux module IDs and patch logic.
        # Only the reviewed header may map its different chunk name and bridge.
        canonical = 'async/'+rows.SIDEBAR
        renamed = rows.SIDEBAR.split('.')[0]+'.1111222233.js'
        target = self.chunks.pop(rows.SIDEBAR)
        self.chunks[renamed] = target
        bootstrap = self.tree['files']['.vite']['files']['build']['files']['early-bootstrap.js']
        bootstrap['raw'] = b'Windows bootstrap'
        bootstrap['integrity']['hash'] = sha(bootstrap['raw'])
        paths = {'header_sha256':profile.WINDOWS_HEADER_DIGEST,'origin':'Store fixture',
                 'bridge':['desktop/early-bootstrap.js','desktop/preload.js'],
                 'files':{'desktop/early-bootstrap.js':bootstrap['integrity']['hash']},
                 'paths':{canonical:'async/'+renamed},'loader_code':{}}
        (self.source/'renderer-1117-windows-inputs.json').write_text(json.dumps(paths))
        state, features = self.run_plan(profile.WINDOWS_HEADER_DIGEST)
        self.assertEqual(state,'ready')
        self.assertIn(id(target),self.edits)
        for key,dep in [('request_snooze','next_chat_needing_me'),('file_history','file_action_search'),
                        ('saved_work_sessions','reply_navigation')]:
            self.assertEqual(features[key]['requires'],[dep])
        self.assertEqual(self.run_plan('unreviewed Store update')[0],'unsupported')
        target['raw'] += b' changed binding'
        target['integrity']['hash'] = sha(target['raw'])
        state, features = self.run_plan(profile.WINDOWS_HEADER_DIGEST)
        self.assertEqual(features['request_snooze']['state'],'unsupported')
        self.assertNotIn(id(target),self.edits)

    def test_linux_1120_paths_are_pinned_and_rechecked(self):
        import renderer_1120_activity as current_activity
        import renderer_1120_rows as current_rows
        import renderer_1120_projects as current_projects
        import renderer_1120_messages as current_messages
        for adapter in (current_activity, current_rows, current_messages):
            self.mock.enter_context(patch.object(adapter, 'patch', lambda n, text, source, pets: text+'\n'+n))
        for name in ('local_projects', 'linked_projects', 'cloud_chat_rows', 'cloud_menu'):
            self.mock.enter_context(patch.object(current_projects, name, lambda text, *args: text+'\nproject edit'))
        canonical = 'async/' + rows.SIDEBAR
        renamed = '163341.82ab1cf1ad.js'
        target = self.chunks.pop(rows.SIDEBAR)
        self.chunks[renamed] = target
        proof = {'header_sha256': profile.LINUX_1120_HEADER_DIGEST, 'origin': 'Linux 1120 fixture',
                 'files': {}, 'paths': {canonical: 'async/' + renamed}, 'loader_code': {}}
        location = self.source / 'renderer-1120-inputs.json'
        location.write_text(json.dumps(proof))
        self.assertEqual(self.run_plan(profile.LINUX_1120_HEADER_DIGEST)[0], 'ready')
        self.assertIn(id(target), self.edits)
        self.assertNotEqual(self.run_plan('unreviewed Linux update')[0], 'ready')
        self.assertNotIn(id(target), self.edits)
        target['raw'] += b' changed native binding'
        target['integrity']['hash'] = sha(target['raw'])
        state, features = self.run_plan(profile.LINUX_1120_HEADER_DIGEST)
        self.assertEqual(state, 'partial')
        self.assertEqual(features['sidebar_ui']['state'], 'unsupported')
        self.assertNotIn(id(target), self.edits)
        proof['header_sha256'] = 'a different desktop'
        location.write_text(json.dumps(proof))
        with self.assertRaisesRegex(ValueError, 'Linux renderer proof'):
            self.run_plan(profile.LINUX_1120_HEADER_DIGEST)

    def test_reviewed_and_changed_targets(self):
        state, features = self.run_plan()
        self.assertEqual(state, 'ready')
        self.assertTrue(all(f['state']=='ready' for f in features.values()))
        del self.chunks[messages.LOCAL_TRANSCRIPT]
        state, features = self.run_plan()
        self.assertEqual(state, 'partial')
        self.assertEqual(features['pet_menu']['state'], 'ready')
        self.assertEqual(features['sidebar_rows']['state'], 'ready')
        self.assertEqual(features['local_transcript']['state'], 'unsupported')
        self.assertIn('Missing reviewed file', features['local_transcript']['reason'])
        self.assertEqual(features['local_history_search']['state'], 'unsupported')

    def test_changed_dependency_blocks_only_dependents(self):
        entry = self.chunks['42.0000000042.js']
        entry['raw'] += b' new native interface'
        entry['integrity']['hash'] = sha(entry['raw'])
        state, features = self.run_plan()
        self.assertEqual(state,'partial')
        self.assertEqual(features['sidebar_rows']['state'],'unsupported')
        self.assertEqual(features['chat_menu']['state'],'unsupported')
        self.assertEqual(features['saved_views']['state'],'ready')
        self.assertEqual(features['pet_dock']['state'],'ready')
        self.assertNotIn(id(self.chunks[rows.ROW]), self.edits)

    def test_failed_hook_rolls_back_its_group_only(self):
        self.mock.enter_context(patch.object(projects,'linked_projects',side_effect=ValueError('wrong hook')))
        state, features = self.run_plan()
        self.assertEqual(state, 'partial')
        self.assertEqual(features['project_controls']['state'],'unsupported')
        self.assertEqual(features['sections']['state'],'unsupported')
        self.assertEqual(features['cloud_chat_menu']['state'],'ready')
        # Only the two independent cloud edits survive in the shared sidebar asset.
        self.assertEqual(self.edits[id(self.chunks[projects.SIDEBAR])].count(b'project edit'),2)

    def test_unrecognised_bridge_is_not_installed(self):
        self.tree['files']['.vite']['files']['build']['files'].pop('preload.js')
        state, features = self.run_plan()
        self.assertEqual(state, 'unsupported')
        self.assertEqual(self.edits,{})
        self.assertTrue(all(row['state']=='unsupported' for row in features.values()))

    def test_loader_allows_data_changes_only(self):
        def loader(revision):
            return ('p.u=e=>"assets/async/"+e+"."+({42:"'+revision+'"})[e]+".js"').encode()
        first, mapping = profile.loader_fingerprint('348410.js',loader('0011223344'))
        second, other = profile.loader_fingerprint('348410.js',loader('6677889900'))
        self.assertEqual(first,second)
        self.assertNotEqual(mapping,other)
        self.assertNotEqual(first,profile.loader_fingerprint('348410.js',b'changed();'+loader('0011223344'))[0])
        with self.assertRaises(ValueError):
            profile.loader_fingerprint('348410.js',loader('not-a-hash'))


if __name__ == '__main__':
    unittest.main()
