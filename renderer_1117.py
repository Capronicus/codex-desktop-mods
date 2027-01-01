"""Per-feature hooks for the reviewed 26.1117 Linux and Microsoft Store renderers."""
import hashlib
import importlib
import json
import re

import renderer_1117_messages
import renderer_1117_projects
import renderer_1117_rows
from renderer_updates import swap

# The stock ASAR header includes the integrity hashes of the renderer and its
# dependencies. This build changed the bundler's factory and export formats.
HEADER_DIGEST = '64d6697bb2f6ac48b48f4793544fb342b095eb589f079a93901d9f345fa5d297'
WINDOWS_HEADER_DIGEST = 'be42dbc4ce8d22052ca312c1ce4e96dbf4053bf3c662558fb3233b61caa24bb3'
LINUX_1120_HEADER_DIGEST = 'c5d68b9ea6cf91b30a48c90b924ba2beace3d363c4fbd51f92df143ec49eefc5'
LINUX_1201_HEADER_DIGEST = 'e1fc402ce7715808019fce558753059c69552d11b1d76b79d1c81ef942e5528c'
LINUX_1209_HEADER_DIGEST = '487da2a9b69e48aa21e5e6d301bb27192678f7c1e0b75484ae5d231d063e5c58'
LINUX_1215_HEADER_DIGEST = '5f440ecf3424f7012d7f55dd0a67006c9008ccb372515d727f53b20836daf63a'
LINUX_1215_61830_HEADER_DIGEST = '1e0cd2e2b0f355dd8abb4925ca3f163a907c3f6e7f15e456638c78e87676f819'
LINUX_1218_HEADER_DIGEST = '5efd6a9c206583942ef36917d389b8e935c1fa7d20c27e6525358c1e557e8c22'
WINDOWS_1218_HEADER_DIGEST = '631b7b666339f78bd4394ec5c6ca55e3a53b1d59b0b0efb3d51cf0d9bbf93b15'
# Only these pinned hashes can select a split adapter. Similar filenames
# are useful diagnostics but cannot select a patch.
SPLIT_BUILDS = {
    LINUX_1201_HEADER_DIGEST: ('1201', '134139.5b191c4331.js'),
    LINUX_1215_HEADER_DIGEST: ('1215', None),
    LINUX_1215_61830_HEADER_DIGEST: ('1215', None),
    LINUX_1218_HEADER_DIGEST: ('1218', None),
    WINDOWS_1218_HEADER_DIGEST: ('1218', None),
    LINUX_1209_HEADER_DIGEST: ('1209', None),  # Menu shares the primary row.
}
REVIEWED_BUILDS = (HEADER_DIGEST, WINDOWS_HEADER_DIGEST, LINUX_1120_HEADER_DIGEST, *SPLIT_BUILDS)
CHAT_MENU = '364303.547a896ba2.js'
ADAPTERS = (renderer_1117_rows, renderer_1117_projects, renderer_1117_messages)


def chat_menu(text):
    # The menu component's onArchive callback shadows its factory's require.
    # Resolve preferences lazily through a function in the factory scope.
    text = swap(text, 'eQ5p:(function(e,t,n){',
                'eQ5p:(function(e,t,n){const cscMenu=()=>n("kpIY").sidebarColours();')
    text = swap(text, 'threadKey:I}){if(p.length<2)return t;',
                'threadKey:I}){const csc=cscMenu();if(p.length<2)return '
                '[csc.menuItem("chat",I),...csc.actionItems("chat",I),...t];')
    return swap(text, '}]}),x=t.find(e=>"archive-thread"===e.id',
                '}]}).concat(csc.moveItems(p)),x=t.find(e=>"archive-thread"===e.id')


def chunk_names():
    return {CHAT_MENU}.union(*(adapter.CHUNKS for adapter in ADAPTERS))


# The reviewed Rspack loaders map numeric chunk IDs to names. Across builds the
# code must still be byte-identical apart from this data table, its source-map
# name and the two startup script names in HTML. Verify each used mapping below.
LOADERS = ('348410', '357055')
TABLE = re.compile(rb'(\.u=e=>"assets/async/"\+e\+"\."\+\(\{)([^{}]+)(\}\)\[e\]\+"\.js")')
PAIR = re.compile(rb'(\d+)(?:e(\d))?:"([a-f0-9]{10})"')
SCRIPT_NAME = re.compile(rb'(?<=/assets/)(348410|357055)\.[a-f0-9]{10}\.js')


def loader_fingerprint(path, data):
    """Digest the original loading code separately from its validated filename map."""
    if path.startswith('web/'):
        return hashlib.sha256(SCRIPT_NAME.sub(rb'\1.REVISION.js', data)).hexdigest(), {}
    tables = list(TABLE.finditer(data))
    if len(tables) != 1:
        raise ValueError('Unrecognised desktop chunk loader')
    table = tables[0]
    mapping = {}
    for pair in table[2].split(b','):
        match = PAIR.fullmatch(pair)
        if not match:
            raise ValueError('Unrecognised desktop chunk filename')
        key = str(int(match[1]) * 10 ** int(match[2] or b'0'))
        if key in mapping:
            raise ValueError('Duplicate desktop chunk ID ' + key)
        mapping[key] = match[3].decode('ascii')
    code = data[:table.start(2)] + b'REVIEWED_CHUNK_MAP' + data[table.end(2):]
    code = re.sub(rb'(//# sourceMappingURL=\d+\.)[a-f0-9]{10}(\.js\.map\s*)$', rb'\1REVISION\2', code)
    return hashlib.sha256(code).hexdigest(), mapping


# Each group applies all of its edits to a private copy. Dependent groups only
# see committed edits, including when several groups touch the same chunk.
FEATURE_LABELS = {
    'desktop_bridge': 'Desktop controls and local data bridge',
    'sidebar_prefs': 'Sidebar preferences',
    'sidebar_ui': 'Sidebar tool launcher',
    'saved_views': 'Saved sidebar views',
    'sidebar_rows': 'Chat colours and activity dates',
    'chat_menu': 'Local chat menu actions',
    'project_controls': 'Project colours and menus',
    'cloud_chat_menu': 'ChatGPT chat colours and menus',
    'sections': 'Custom section colours and nesting',
    'pet_dock': 'Wide chat layout and docked pet',
    'pet_menu': 'Floating pet controls',
    'local_transcript': 'Local timestamps and token lines',
    'reply_navigation': 'Reply bookmarks and navigation',
    'cloud_transcript': 'ChatGPT message timestamps',
    'local_history_search': 'Local chat history search',
    'branch_comparison': 'Compare chat branches',
    'next_step_notes': 'Next-step notes',
    'token_usage_view': 'Token usage view',
    'activity_sort': 'Activity sorting',
    'group_sort_modes': 'Per-project and per-section chat order',
    'next_chat_needing_me': 'Next chat needing me',
    'project_catchup': 'Project catch-up',
    'shared_file_indicator': 'Shared-file activity',
    'file_action_search': 'Search by file and project',
    'request_snooze': 'Snooze individual waiting requests',
    'file_history': 'File history',
    'saved_work_sessions': 'Saved work sessions',
}

# The old layouts are coupled at the original factory/whole-bundle level.
# Only advertise those hook sets once their original complete patch succeeds.
def previous_report(header_digest, profile, error=None):
    features = []
    live = {'activity_sort','group_sort_modes','next_chat_needing_me','project_catchup','shared_file_indicator','request_snooze'}
    for key, label in FEATURE_LABELS.items():
        reason = str(error) if error else ('Live group activity requires the 26.1117 renderer adapter.'
                                           if key in live else None)
        row = {'id': key, 'label': label, 'state': 'unsupported' if reason else 'ready',
               'method': profile}
        if reason:
            row['reason'] = reason
        features.append(row)
    return {'state': 'unsupported' if error else 'partial', 'profile': profile,
            'desktop_header_sha256': header_digest, 'method': 'validated together', 'features': features}


class UnsupportedBuild(ValueError):
    def __init__(self, report):
        self.report = report
        super().__init__('No supported user-facing features for this desktop build. ' +
                         next((f['reason'] for f in report['features'] if f.get('reason')), ''))


def is_profile_candidate(tree, header_digest):
    if header_digest in REVIEWED_BUILDS:
        return True
    entries = tree.get('files', {}).get('webview', {}).get('files', {}).get('assets', {}).get('files', {})
    async_files = entries.get('async', {}).get('files', {})
    # Module IDs and chunk names of the older catalogue are independent.
    candidates = {name.split('.')[0] for name in chunk_names()}
    return len(candidates.intersection(name.split('.')[0] for name in async_files)) >= 2


def split_profile(profile, header_digest):
    """Keep adapter filenames stable across reviewed rebuilds of the same renderer."""
    revision = profile.get('revisions', {}).get(header_digest)
    if revision is None:
        return profile
    files = profile['files']
    requirements = profile['requirements']
    if 'bridge' in revision:
        # Store builds share the renderer but ship a different main process.
        # Replace the entire bridge set, including files absent on Windows.
        files = {path: digest for path, digest in files.items() if not path.startswith('desktop/')}
        requirements = {**requirements, 'bridge': revision['bridge']}
    return {**profile, **revision, 'header_sha256': header_digest,
            'requirements': requirements, 'files': {**files, **revision['files']}}


def plan(tree, read, source, header_digest):
    import renderer_1117_activity as activity
    from mod_assets import asset_text

    proof = json.loads((source / 'renderer-1117-inputs.json').read_text(encoding='utf-8'))
    assets = tree['files']['webview']['files']['assets']['files']
    directory = assets['async']['files']
    desktop = tree['files']['.vite']['files']['build']['files']
    package = json.loads(read(tree['files']['package.json']))
    if (package.get('name'), package.get('main')) != ('openai-codex-electron', '.vite/build/early-bootstrap.js'):
        raise ValueError('Unrecognised desktop entry point')
    rows, projects, messages = ADAPTERS
    chat_menu_chunk, menu_transform = CHAT_MENU, chat_menu
    texts, checked, ready, features = {}, {}, set(), []
    loader_maps = {}
    paths = {}
    if header_digest == WINDOWS_HEADER_DIGEST:
        # The Store release has the same hook bindings as Linux. Its boot files,
        # platform-specific dependencies and six renderer filenames differ.
        windows = json.loads((source / 'renderer-1117-windows-inputs.json').read_text(encoding='utf-8'))
        if windows['header_sha256'] != header_digest:
            raise ValueError('The Microsoft Store renderer proof does not match the desktop build')
        proof['origin'] = windows['origin']
        proof['files'].update(windows['files'])
        proof['loader_code'].update(windows['loader_code'])
        proof['requirements']['bridge'] = windows['bridge']
        paths.update(windows['paths'])
    if header_digest == LINUX_1120_HEADER_DIGEST:
        import renderer_1120_rows as rows
        import renderer_1120_projects as projects
        import renderer_1120_messages as messages
        import renderer_1120_activity as activity
        linux = json.loads((source / 'renderer-1120-inputs.json').read_text(encoding='utf-8'))
        if linux['header_sha256'] != header_digest:
            raise ValueError('The Linux renderer proof does not match the desktop build')
        proof['origin'] = linux['origin']
        proof['files'].update(linux['files'])
        proof['loader_code'].update(linux['loader_code'])
        paths.update(linux['paths'])
    if header_digest in SPLIT_BUILDS:
        build, chat_menu_chunk = SPLIT_BUILDS[header_digest]
        rows, projects, messages, activity = (
            importlib.import_module(f'renderer_{build}_{part}')
            for part in ('rows', 'projects', 'messages', 'activity'))
        if chat_menu_chunk is None:
            chat_menu_chunk, menu_transform = rows.ROW, rows.chat_menu
        proof = json.loads((source / f'renderer-{build}-inputs.json').read_text(encoding='utf-8'))
        proof = split_profile(proof, header_digest)
        paths.update(proof.get('paths', {}))
        if proof['header_sha256'] != header_digest:
            raise ValueError('The split-archive renderer proof does not match the desktop build')
    # Recent builds combine the primary row and its entries in one chunk.
    row_chunks = list(dict.fromkeys((rows.ROW, rows.ENTRIES)))
    if hasattr(rows, 'SECOND_ROW'):
        row_chunks.append(rows.SECOND_ROW)
    for reviewed_path in proof['loader_code']:
        prefix = reviewed_path.split('.')[0]
        if prefix in LOADERS and reviewed_path not in paths:
            names = [name for name in assets if name.split('.')[0] == prefix and name.endswith('.js')]
            paths[reviewed_path] = names[0] if len(names) == 1 else None
    method = 'reviewed desktop build' if header_digest in REVIEWED_BUILDS else 'reviewed feature inputs'

    def entry(path):
        actual = paths.get(path, path)
        if not actual:
            return None
        folder, slash, name = actual.partition('/')
        if not slash:
            return assets.get(actual)
        if folder == 'async':
            return directory.get(name)
        if folder == 'desktop':
            return desktop.get(name)
        return tree['files']['webview']['files'].get(name)

    def verify(path):
        if path not in checked:
            component = entry(path)
            digest = proof['files'].get(path)
            if not digest:
                reason = 'No reviewed fingerprint for ' + path
            elif not component:
                reason = 'Missing reviewed file ' + path
            else:
                actual = read(component)
                actual_digest = hashlib.sha256(actual).hexdigest()
                reason = None
                if component.get('integrity', {}).get('hash') != actual_digest:
                    reason = 'Integrity mismatch in ' + path
                elif path in proof['loader_code']:
                    try:
                        measured, mapping = loader_fingerprint(path, actual)
                    except ValueError:
                        measured, mapping = None, {}
                    if measured != proof['loader_code'][path]:
                        reason = 'Changed renderer startup code in ' + path
                    elif path.startswith('web/') and any(
                        match[0].decode('ascii') not in paths.values() for match in SCRIPT_NAME.finditer(actual)
                    ):
                        reason = 'Unrecognised startup script in ' + path
                    elif mapping:
                        loader_maps[path.split('.')[0]] = mapping
                elif actual_digest != digest:
                    reason = 'Changed reviewed file ' + path
                if not reason and path.startswith('async/'):
                    filename = paths.get(path, path).split('/')[-1]
                    chunk_id, suffix, _ = filename.split('.')
                    for loader in proof['routing'].get(path, []):
                        if loader_maps.get(loader, {}).get(chunk_id) != suffix:
                            reason = 'Changed renderer routing for ' + path
                            break
            checked[path] = reason
        return checked[path]

    for path in proof['loader_code']:
        verify(path)

    def adapter(fn, name):
        return ('async/' + name, lambda text: fn(name, text, source, pet_assets))

    def group(key, dependencies=(), requirements=(), edits=()):
        missing = [name for name in dependencies if name not in ready]
        files = sorted(set(path for path, _ in edits).union(
            *(proof['requirements'][group_name] for group_name in requirements)))
        problems = []
        if not missing:
            problems = [error for path in files if (error := verify(path))]
        reason = ('Requires ' + ', '.join(FEATURE_LABELS[name] for name in missing)) if missing else None
        if problems:
            reason = ', '.join(problems[:3]) + (f' and {len(problems)-3} more' if len(problems) > 3 else '')
        if not reason:
            stage = {}
            try:
                for path, transform in edits:
                    old = stage.get(path, texts.get(path))
                    if old is None:
                        old = read(entry(path)).decode('utf-8')
                    new = transform(old)
                    if old == new:
                        raise ValueError('No matching edit in ' + path)
                    stage[path] = new
            except (ValueError, KeyError) as error:
                reason = 'Renderer hook mismatch: ' + str(error)
            else:
                texts.update(stage)
                ready.add(key)
        row = {'id': key, 'label': FEATURE_LABELS[key], 'state': 'unsupported' if reason else 'ready',
               'method': 'required features' if not files else method, 'requires': list(dependencies),
               'reviewed_inputs': len(files)}
        if reason:
            row['reason'] = reason
        features.append(row)

    bridge = [('desktop/'+name, lambda text, mod=mod: text+'\n'+asset_text(source, mod))
              for name, mod in [('early-bootstrap.js','chat-details-main.cjs'),('preload.js','chat-details-preload.cjs')]]
    if hasattr(messages, 'connect_links'):
        bridge.append(('async/' + activity.METRICS, messages.connect_links))
    group('desktop_bridge', requirements=('bridge',), edits=bridge)
    pet_assets = {name.split('-spritesheet-')[0]:'/assets/'+name for name in proof['requirements']['pet_art']}
    group('sidebar_prefs', ('desktop_bridge',), ('loader','store','react'), [adapter(rows.patch, rows.PREFS)])
    group('sidebar_ui', ('sidebar_prefs',), edits=[adapter(rows.patch, rows.SIDEBAR)])
    group('sidebar_rows', ('sidebar_prefs',), ('row_selectors',), [adapter(rows.patch, n) for n in row_chunks])
    group('saved_views', ('sidebar_ui',))
    group('chat_menu', ('sidebar_rows',), edits=[('async/'+chat_menu_chunk, menu_transform)])
    group('project_controls', ('sidebar_rows',), edits=[
        ('async/'+projects.SIDEBAR, projects.local_projects), ('async/'+projects.SIDEBAR, projects.linked_projects)])
    cloud_edits = [('async/'+projects.SIDEBAR, projects.cloud_chat_rows)]
    if header_digest in SPLIT_BUILDS:
        cloud_edits.append(('async/'+projects.CHATGPT_MENU, projects.cloud_menu))
    else:
        cloud_edits.extend([
            ('async/'+projects.SIDEBAR, lambda text: projects.cloud_menu(text, 'FljZ:(function(e,t,n){')),
            ('async/'+projects.CHATGPT_MENU, lambda text: projects.cloud_menu(text, 'FljZ(e,t,n){'))])
    group('cloud_chat_menu', ('sidebar_rows',), edits=cloud_edits)
    group('sections', ('project_controls',), edits=[adapter(messages.patch, messages.SECTIONS)])
    group('pet_dock', ('desktop_bridge',), ('loader','react','pet_selectors','timeline','pet_art'),
          [('async/'+messages.SHELL, lambda text: messages.layout(text, (source / 'chat-layout.js').read_text(encoding='utf-8'), pet_assets))]
          if header_digest in SPLIT_BUILDS else [adapter(messages.patch, messages.SHELL)])
    group('pet_menu', ('desktop_bridge',), ('loader',), [adapter(messages.patch, messages.PET_MENU)])
    group('local_transcript', ('desktop_bridge',), ('loader','react','timeline'), [adapter(messages.patch, messages.LOCAL_TRANSCRIPT)])
    group('cloud_transcript', ('desktop_bridge',), ('loader','react','cloud_graph'), [adapter(messages.patch, messages.CLOUD_TRANSCRIPT)])
    group('reply_navigation', ('sidebar_ui', 'local_transcript'))
    for key in ('local_history_search', 'branch_comparison', 'next_step_notes', 'token_usage_view'):
        group(key, ('reply_navigation',))
    group('activity_sort', ('sidebar_ui',), ('row_selectors','activity_selectors'), [adapter(activity.patch, n) for n in sorted(activity.CHUNKS)])
    group('group_sort_modes', ('activity_sort',))
    group('next_chat_needing_me', ('activity_sort',))
    group('project_catchup', ('next_chat_needing_me','reply_navigation'))
    group('shared_file_indicator', ('activity_sort','reply_navigation'))
    group('file_action_search', ('local_history_search',))
    group('request_snooze', ('next_chat_needing_me',))
    group('file_history', ('file_action_search',))
    group('saved_work_sessions', ('reply_navigation',))
    state = 'ready' if len(ready) == len(features) else 'partial' if ready - {'desktop_bridge', 'sidebar_prefs'} else 'unsupported'
    report = {'state':state, 'profile':proof['origin'], 'desktop_header_sha256':header_digest,
              'method':method, 'features':features}
    return report, [(entry(path), text.encode('utf-8')) for path,text in sorted(texts.items())]
