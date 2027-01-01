#!/usr/bin/env python3
"""Install, launch or remove the local Codex sidebar colour mod for Linux."""
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import time


SOURCE = Path(__file__).resolve().parent
if str(SOURCE) not in sys.path:
    sys.path.insert(0, str(SOURCE))
from mod_assets import asset_text
import runtime_cache

SYSTEM = Path('/usr/lib/chatgpt')
ARCHIVE = SYSTEM / 'resources/app.asar'
DATA = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share')
INSTALL = DATA / 'codex-sidebar-colours'
CACHE = Path(os.environ.get('XDG_CACHE_HOME') or Path.home() / '.cache') / 'codex-sidebar-colours'
DESKTOP = DATA / 'applications/chatgpt.desktop'
STOCK_DESKTOP = Path('/usr/share/applications/chatgpt.desktop')
MARKER = 'X-Codex-Sidebar-Colours=true'
ASSET = 'app-primary-f921a74f3eba.js'
ORIGINAL_HASH = '43c553113064956188f435bd0ce433aa46dad054aeb8e9919c2495b0482182a0'
MOD_FILES = ('sidebar-colours.py', 'runtime_cache.py', 'asar.py', 'sidebar-colours.js', 'chat-details-main.cjs',
             'chat-details-preload.cjs', 'chat-details.js', 'chat-details-cloud.js',
             'renderer_updates.py', 'renderer-modules.json', 'chat-layout.js', 'sidebar-nesting.js', 'chat-word-animation.js', 'sidebar-views.js',
             'renderer_1215_rows.py', 'renderer_1215_projects.py', 'renderer_1215_messages.py',
             'renderer_1215_activity.py', 'renderer-1215-inputs.json',
             'renderer_1218_rows.py', 'renderer_1218_projects.py', 'renderer_1218_messages.py',
             'renderer_1218_activity.py', 'renderer-1218-inputs.json',
             'renderer_1209_rows.py', 'renderer_1209_projects.py', 'renderer_1209_messages.py',
             'renderer_1209_activity.py', 'renderer-1209-inputs.json',
             'renderer_1201_rows.py', 'renderer_1201_projects.py', 'renderer_1201_messages.py',
             'renderer_1201_activity.py', 'renderer-1201-inputs.json', 'renderer_1120_rows.py', 'renderer_1120_projects.py', 'renderer_1120_messages.py',
             'renderer_1120_activity.py', 'renderer-1120-inputs.json', 'renderer_1117.py', 'renderer_1117_messages.py', 'renderer_1117_projects.py', 'renderer_1117_rows.py',
             'mod_assets.py', 'renderer-1117-inputs.json', 'renderer-1117-windows-inputs.json',
             'project-folders.cjs', 'local-history-search.cjs', 'chat-history-search.js',
             'chat-review-tools.cjs', 'chat-review-tools.js', 'renderer_1117_activity.py', 'sidebar-activity.js',
             'group-chat-tools.js', 'project-insights.cjs', 'project-insights.js', 'project-inbox.js',
             'saved-work-sessions.cjs', 'saved-work-sessions.js')
TRANSCRIPT = 'virtualized-turn-list-849fe48ea6b5.js'
CLOUD_TRANSCRIPT = 'chatgpt-conversation-turn-content-48014b7b6a96.js'


def subst(source, old, new, count=1):
    if source.count(old) != count:
        raise ValueError('Unrecognised sidebar renderer. Install a compatible mod for this app version.')
    return source.replace(old, new)


def modify(js):
    from renderer_updates import section_colour_action, nest_sections
    js = nest_sections(js, (SOURCE/'sidebar-nesting.js').read_text(encoding='utf-8'), legacy=True)
    section_marker = '{id:`section-chat-actions-separator`,type:`separator`}'
    js = subst(js, section_marker, section_colour_action('d') + section_marker)
    # The renderer's own selector resolves the membership of a keyed thread, even
    # when it appears in Recents/Pinned and its project hasn't been expanded.
    js = subst(js, 'nt=$e===`sidebar`||tt||et,rt=Ke()',
               'nt=$e===`sidebar`||tt||et,cscKey=nt?Se?.[Q5e.sidebarThreadId]:null,'
               'cscOwner=Z(cscKey?Mme:null,cscKey),cscProjects=Y(cscOwner?sidebarColourLocalProjects:null),'
               'cscAccount=Y(cscOwner?Zh:null),cscDisplayOwner=cscOwner?tx(cscOwner,cscProjects,cscAccount)??cscOwner:e.sidebarColourOwner,'
               'cscId=cscKey?qg(cscKey)?.threadId:null,'
               'cscServer=Z(cscId?HT:null,cscId),cscStable=cscServer?Mm(cscServer):cscKey??e.sidebarColourId,'
               'cscTemporary=cscKey??e.sidebarColourPending,rt=Ke()')
    js = subst(js, 'ft=`${ot}-recording`,pt;t[0]',
               'ft=`${ot}-recording`,pt;(0,aK.useEffect)(()=>{sidebarColours.migrate(cscTemporary,cscStable)},[cscTemporary,cscStable]);t[0]')
    js = subst(js, '(Zat,{...Se,ref:n,className:Bn,',
               '(Zat,{...Se,"data-csc-chat-key":nt?cscStable:void 0,"data-csc-owner":nt?cscDisplayOwner:void 0,'
               '"data-csc-activity-day":nt?sidebarColours.activityDay(Se?.["data-csc-updated"]??e.sidebarColourUpdated):void 0,'
               '"data-csc-cloud-pinned":nt&&e.sidebarColourPinned?"true":void 0,ref:n,className:Bn,')
    js = subst(js, 'className:Kn,dir:`auto`,children:qn',
               'className:Kn,dir:`auto`,"data-csc-chat-label":"",children:qn')
    js = subst(js, 'y=i==null?c:(0,RQ.jsx)(`span`,{className:i,children:c})',
               'y=(0,RQ.jsx)(`span`,{className:i,"data-csc-project-label":"",children:c})')
    js = subst(js, 'return T6n({archiveEnabled:', 'return T6n({cscProject:r.projectId,archiveEnabled:', 2)
    js = subst(js, 'function T6n({archiveEnabled:e', 'function T6n({cscProject,archiveEnabled:e')
    js = subst(js, 'icon:d0.edit,message:f0.edit,onSelect:a},...m.length',
               'icon:d0.edit,message:f0.edit,onSelect:a},sidebarColours.menuItem("project",cscProject),...sidebarColours.actionItems("project",cscProject),...m.length')
    js = subst(js, 'selectedThreadKeys:i,threadKey:a}){if(i.length<2)return t;',
               'selectedThreadKeys:i,threadKey:a}){if(i.length<2)return [sidebarColours.menuItem("chat",a),...sidebarColours.actionItems("chat",a),...t];')
    js = re.sub(r'(selectedThreadKeys:i,threadKey:a\}\)\{if\(i.length<2.{1,4500}?\.flatMap\(.{1,4500}?\}\)),(\w+)=t\.find',
                r'\1.concat(sidebarColours.moveItems(i)),\2=t.find', js, count=1)
    # Carry the native last-update timestamps through the local, remote task and
    # pending row adapters. Updating the colour never writes to a chat's history.
    for fields, timestamp in [
        ('hostId:y,id:m,kind:`local`,pinned:o,selected:s,title:void 0', 'Ie?.updatedAtMs??p?.updatedAt??g??e.at'),
        ('hostId:null,id:t,kind:`remote`,pinned:o,selected:s,title:e.task.title??``', 'e.task.updated_at??e.task.created_at'),
        ('hostId:n.hostId,id:e.key,kind:`local`,pinned:o,selected:s,title:n.title', 'e.at??n.task?.createdAt'),
        ('hostId:n.hostId,id:r,kind:`local`,pinned:o,selected:s,title:n.label', 'n.createdAt'),
    ]:
        attributes = 'Zw.sidebarThreadRow({active:d,' + fields + '})'
        fork = (',"data-csc-fork-id":f,"data-csc-fork-host":y,"data-csc-fork-parent":p?.forkedFromId??Ie?.forkedFromId'
                if 'title:void 0' in fields else '')
        js = subst(js, 'dataAttributes:' + attributes,
                   'dataAttributes:{...' + attributes + ',"data-csc-updated":' + timestamp + fork + '}')
    # ChatGPT conversations use a different row adapter. Use its server ID and
    # project ID both inside the project and when the same row appears in Recents.
    js = subst(js, '(aY,{ref:R,floatStatusIconsEnd:!0,revealActionsOnStatusHover:',
               '(aY,{sidebarColourId:(i??S)?z_(i??S):void 0,sidebarColourPending:S?z_(S):void 0,'
               'sidebarColourOwner:g??r?.gizmo_id,sidebarColourPinned:fe,'
               'sidebarColourUpdated:r?.update_time??r?.create_time??te,ref:R,floatStatusIconsEnd:!0,revealActionsOnStatusHover:')
    js = subst(js, 'pn=(0,y$.jsx)(`div`,{className:`flex flex-col gap-px`,children:(0,y$.jsx)(Wt,',
               'pn=(0,y$.jsx)(`div`,{"data-csc-project-group":C,className:`flex flex-col gap-px`,children:(0,y$.jsx)(Wt,')
    js = subst(js, '{id:`organization`,items:i},{id:`continue`,items:r?[]:m}',
               '{id:`organization`,items:t.surface===`sidebar`&&t.conversationId?'
               '[sidebarColours.menuItem("chat",z_(t.conversationId)),...i]:i},{id:`continue`,items:r?[]:m}')
    js = subst(js, '(qJn,{ref:ne,linkedLocalProjectId:T,', '(qJn,{ref:ne,projectId:C,linkedLocalProjectId:T,')
    # Read the prop at the top: the block patched below declares its own `let e`,
    # so `e.projectId` inside it throws "Cannot access 'e' before initialization".
    js = subst(js, 'function qJn(e){"use forget";let t=(0,XJn.c)(59)',
               'function qJn(e){"use forget";let cscProjectId=e.projectId,cscLinked=e.linkedLocalProjectId,t=(0,XJn.c)(60)')
    js = subst(js, 't[16]!==E){if(D=[{id:C,message:w,icon:T,onSelect:E},',
               't[16]!==E||t[59]!==cscProjectId){t[59]=cscProjectId;if(D=[sidebarColours.menuItem("project",cscProjectId),...sidebarColours.actionItems("project",cscProjectId??cscLinked,cscLinked),'
               '{id:C,message:w,icon:T,onSelect:E},')
    # Module declarations/imports remain at top level. The code runs before the
    # first call of an exported lazy component, independently of load order.
    bindings = """import {
      $Bn as sidebarColourLocalProjects, zcr as initializePreferences, $cr as preferencesReady,
      Lcr as getPreference, qcr as setPreference, Rcr as preferenceKeys, Qcr as watchPreferencePrefix,
      wln as readProjectPage,
    } from './app-initial-fdea07eb2719.js';"""
    init = """initializePreferences();
      const sidebarColours = createSidebarColours({
        preferencesReady, getPreference, setPreference, preferenceKeys, watchPreferencePrefix, readProjectPage
      });"""
    return '\n'.join([bindings, (SOURCE / 'sidebar-views.js').read_text(encoding='utf-8'), (SOURCE / 'chat-word-animation.js').read_text(encoding='utf-8'), asset_text(SOURCE, 'sidebar-colours.js'), init, js])


def legacy_chat_layout(js):
    js = subst(js, '(0,TL.useEffect)(CL,c),null}function CL()', '(0,TL.useEffect)(CL,c),cscLayoutElement(TL)}function CL()')
    adapter = """
      import {Ckt as initLocal, jkt as initCloud, Qkt as initSprite, qkt as initAssets,
        Hkt as initAvatars, xkt as localPet, Ekt as cloudPet, Zkt as petSprite,
        Kkt as petAssets, Bkt as avatarOptions, Vkt as spriteSource} from './app-initial-fdea07eb2719.js';
      function cscUseNativePet() {
        initLocal(); initCloud(); initSprite(); initAssets(); initAvatars();
        const open=V(oE), choice=ME(), id=choice.selectedAvatarId ?? choice.selectedAvatar.id;
        const local=W(localPet,id).data, cloud=W(cloudPet,id).pet;
        const avatar=avatarOptions(local && [local],cloud && [cloud]).find(pet=>pet.id===id);
        return {overlayOpen:open,avatar,source:avatar && spriteSource(avatar),sprite:petSprite,assets:petAssets,
          summon:()=>_e.dispatchMessage("avatar-overlay-open",{})};
      }
    """
    return js + '\n' + adapter + (SOURCE/'chat-layout.js').read_text(encoding='utf-8')


def signature():
    values = []
    for source in (ARCHIVE, SYSTEM / 'ChatGPT', SYSTEM / 'resources/linux-package-metadata.json'):
        info = source.stat()
        values.append([info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns])
    webview = ARCHIVE.with_name('webview.asar')
    if webview.exists():
        info = webview.stat()
        values.append([info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns])
    return values


def digest(data):
    return hashlib.sha256(data).hexdigest()


def patch_archive(destination, archive=None):
    from renderer_1117 import UnsupportedBuild, is_profile_candidate, plan, previous_report
    from asar import Archive
    with Archive(archive or ARCHIVE) as app:
        tree = app.tree
        assets = tree['files']['webview']['files']['assets']['files']
        desktop = tree['files']['.vite']['files']['build']['files']
        read = app.read
        legacy = [
            (ASSET, assets, ORIGINAL_HASH, None),
            ('app-runtime-5d97b89a192d.js', assets, 'f0ffe0fab823edda8f832b1e56118119a01b5d1cfb269ef27f87837fdbf2849f', None),
            (TRANSCRIPT, assets, 'c3d825dfdf4b36bd83dd56a7948ef4f0807f325b0de60763acca9af8eafe4426', 'chat-details.js'),
            (CLOUD_TRANSCRIPT, assets, 'fbe067e82f77aa9026e2badb1992111faebda490bbe4beb867096b0370ca5fee', 'chat-details-cloud.js'),
            ('early-bootstrap.js', desktop, '466efbe496786705721ae93dd7cd2be7c08d0f760d53adf984dfde77af93fecf', 'chat-details-main.cjs'),
            ('preload.js', desktop, 'aa8be920fd14a9b98eca16c91d97a55105b196698fda36d5063e966620a0c54a', 'chat-details-preload.cjs'),
        ]
        def legacy_patches():
            from renderer_updates import add_pet_controls
            for name, entry in assets.items():
                if name.startswith('avatar-overlay-') and name.endswith('.js'):
                    original = read(entry)
                    patched = add_pet_controls(original)
                    if patched != original:
                        yield entry, patched
            for name, directory, expected, extension in legacy:
                entry = directory[name]
                original = read(entry)
                if digest(original) != expected:
                    raise ValueError(f'Incompatible desktop asset: {name}')
                js = original.decode()
                if name == ASSET:
                    js = modify(js)
                elif name == 'app-runtime-5d97b89a192d.js':
                    js = legacy_chat_layout(js)
                elif name == TRANSCRIPT:
                    js = subst(js, '"data-turn-key":p,children:x', '"data-turn-key":p,children:withChatDetails(i,x,L,ke)')
                elif name == CLOUD_TRANSCRIPT:
                    js = subst(js, 'function aP(e){let t=(0,wP.c)(496)', 'function aP(e){let t=(0,wP.c)(497)')
                    js = subst(js, 't[4]!==y||t[5]!==k?(we=e=>(0,$.jsx)(yC,{item:k,index:y,children:e}),t[4]=y',
                               't[496]!==f||t[4]!==y||t[5]!==k?(we=e=>(0,$.jsx)(yC,{item:k,index:y,children:withCloudChatTime(e,k,f)}),t[496]=f,t[4]=y')
                if extension:
                    js += '\n' + asset_text(SOURCE, extension)
                yield entry, js.encode()

        def updated_patches():
            from renderer_updates import renderer_patches
            package = json.loads(read(tree['files']['package.json']))
            if (package.get('name'), package.get('main')) != ('openai-codex-electron', '.vite/build/early-bootstrap.js'):
                raise ValueError('Unrecognised desktop entry point')
            # These two bridges append independent Electron code. Check the native
            # entry points before adding the read-only IPC handler to the new app.
            for name, extension, anchors in [
                ('preload.js','chat-details-preload.cjs',(b'require("electron")',b'contextBridge.exposeInMainWorld')),
                ('early-bootstrap.js','chat-details-main.cjs',(b'require("electron")',b'app.whenReady')),
            ]:
                entry = desktop[name]
                data = read(entry)
                if not all(a in data for a in anchors):
                    raise ValueError('Unrecognised desktop entry point '+name)
                yield entry, data + b'\n' + asset_text(SOURCE, extension).encode('utf-8')
            pet_assets = {match[1]: '/assets/' + name for name in assets
                          if (match := re.fullmatch(r'([a-z-]+)-spritesheet-v\d+\.[0-9a-f]+\.webp', name))}
            if 'codex' not in pet_assets:
                raise ValueError('Missing built-in pet artwork')
            yield from renderer_patches(assets['async']['files'], read, SOURCE, pet_assets)

        header_digest = app.header_digest
        if ASSET not in assets and is_profile_candidate(tree, header_digest):
            report, patches = plan(tree, read, SOURCE, header_digest)
            # Reused numeric chunk IDs alone do not supersede an earlier
            # supported renderer. Its original complete validation is definitive.
            if report['state'] != 'ready':
                try:
                    original_patches = list(updated_patches())
                except (ValueError, KeyError):
                    pass
                else:
                    patches = original_patches
                    report = previous_report(header_digest, 'reviewed module catalogue')
        else:
            profile = 'legacy pinned assets' if ASSET in assets else 'reviewed module catalogue'
            try:
                patches = list(legacy_patches() if ASSET in assets else updated_patches())
                report = previous_report(header_digest, profile)
            except (ValueError, KeyError) as error:
                report = previous_report(header_digest, profile, error)
                patches = []
        if destination is None:
            return report
        if report['state'] == 'unsupported':
            raise UnsupportedBuild(report)
        app.write(destination, patches)
        return report


def qt_arg(arg):
    # Desktop Entry Exec has two escaping layers: the value, then the argument.
    escaped = ''.join('\\' + c if c in '\\"$`' else c for c in str(arg))
    return '"' + escaped.replace('\\', '\\\\').replace('%', '%%') + '"'


def desktop_text():
    text = STOCK_DESKTOP.read_text(encoding='utf-8')
    old = 'Exec=chatgpt %U'
    return subst(text, old, f'Exec=/usr/bin/python3 {qt_arg(INSTALL / "sidebar-colours.py")} launch %U\n{MARKER}')


def runtime_sizes(target):
    # Compare cached sizes on launch without rereading hundreds of MB of archives.
    resources = target / 'resources'
    if not all(runtime_cache.ordinary(p, stat.S_ISDIR) for p in (target, resources)):
        raise ValueError('Expected an ordinary desktop copy.')
    files = [target / 'ChatGPT', resources / 'app.asar']
    if ARCHIVE.with_name('webview.asar').exists():
        files.append(resources / 'webview.asar')
    result = {}
    for path in files:
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or not info.st_size:
            raise ValueError('Incomplete desktop copy.')
        result[path.name] = info.st_size
    return result


def valid_runtime(target):
    try:
        sizes = runtime_sizes(target)
        manifest = target / 'resources/codex-mod-build.json'
        if not runtime_cache.ordinary(manifest, stat.S_ISREG) or manifest.stat().st_size > 1024 * 1024:
            return False
        info = json.loads(manifest.read_text(encoding='utf-8'))
        return (isinstance(info, dict) and info.get('sizes') == sizes
                and os.access(target / 'ChatGPT', os.X_OK))
    except (OSError, ValueError):
        return False


def build_info():
    # This identifier is the same for a given patch on Linux and Windows.
    source = hashlib.sha256()
    for name in MOD_FILES:
        source.update(name.encode() + b'\0')
        source.update((SOURCE / name).read_bytes().replace(b'\r\n', b'\n'))
    return {'version': '0.18.2', 'build': source.hexdigest()[:12]}


def add_cached_report(result, manifest):
    try:
        report = json.loads(manifest.read_text(encoding='utf-8')).get('compatibility')
    except (OSError, ValueError, AttributeError):
        return
    if isinstance(report, dict):
        result['compatibility'] = report
        result['compatibility_source'] = 'cached runtime'
        if report.get('state') == 'partial':
            result['patch_state'] = 'partial'


def revision_for(before):
    return digest(b''.join((SOURCE / name).read_bytes() for name in MOD_FILES)
                  + repr(before).encode())[:16]


def runtime_for(before):
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    revision = revision_for(before)
    # A unique directory lets an already-running instance finish using its files.
    for target in sorted(CACHE.glob('runtime-' + revision + '-*')):
        if valid_runtime(target):
            return target
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        stage = Path(tmp) / 'app'
        stage.mkdir()
        resources = stage / 'resources'
        resources.mkdir()
        for item in SYSTEM.iterdir():
            dest = stage / item.name
            if item.name == 'ChatGPT':
                shutil.copy2(item, dest)
            elif item.name != 'resources':
                dest.symlink_to(item)
        for item in (SYSTEM / 'resources').iterdir():
            if item.name not in ('app.asar', 'webview.asar'):
                (resources / item.name).symlink_to(item)
        report = patch_archive(resources / 'app.asar')
        manifest = {**build_info(), 'compatibility': report, 'sizes': runtime_sizes(stage)}
        (resources / 'codex-mod-build.json').write_text(json.dumps(manifest), encoding='utf-8')
        if before != signature():
            raise ValueError('The desktop package changed while rebuilding the mods. Try again after the update finishes.')
        target = CACHE / ('runtime-' + revision + '-' + Path(tmp).name)
        stage.rename(target)
    return target


def cache_entries(measure=True):
    state = read_state('runtime.json')
    target = Path(state.get('path') or '')
    current = target.name if target.parent == CACHE else None
    return runtime_cache.inspect_cache(CACHE, current, state.get('previous'),
                                       runtime_cache.linux_busy(CACHE), SYSTEM, measure)


def prune_runtimes():
    # Interrupted staging directories are only visible here under the launch lock.
    for stale in CACHE.glob('tmp*'):
        if re.fullmatch(r'tmp[0-9a-z_]{8}', stale.name) and stale.is_dir() and not stale.is_symlink():
            shutil.rmtree(stale, ignore_errors=True)
    rows = cache_entries(measure=False)
    for row in rows:
        # Legacy directories require explicit review in Desktop maintenance.
        if row['reason'] == 'unused' and '-tmp' in row['name']:
            shutil.rmtree(CACHE / row['name'], ignore_errors=True)
    retry = INSTALL / 'cleanup.pending'
    if any(row['reason'] in ('unknown', 'running') or
           (row['reason'] == 'unused' and '-tmp' in row['name'] and (CACHE / row['name']).exists())
           for row in rows):
        retry.touch()
    else:
        retry.unlink(missing_ok=True)


def try_prune(on_launch=False):
    # A busy copy or a permission issue should never prevent startup.
    try:
        if on_launch and time.time() - (INSTALL / 'cleanup.pending').stat().st_mtime < 3600:
            return
        prune_runtimes()
    except OSError:
        pass


def save_runtime(target, before, prune=True):
    old = read_state('runtime.json')
    prior = Path(old.get('path') or '')
    previous = old.get('previous') if prior == target else prior.name if prior.parent == CACHE else None
    atomic_write(INSTALL / 'build-ready.json', (target / 'resources/codex-mod-build.json').read_bytes())
    atomic_write(INSTALL / 'runtime.json', json.dumps({'path': str(target), 'system': before,
                                                       'previous': previous}).encode())
    (INSTALL / 'unsupported.json').unlink(missing_ok=True)
    if prune:
        try_prune()


def install():
    desktop = desktop_text()
    if DESKTOP.exists() and MARKER not in DESKTOP.read_text(encoding='utf-8').splitlines():
        raise ValueError(f'An existing personal launcher already uses {DESKTOP}. It has been preserved.')
    before = signature()
    target = runtime_for(before)
    INSTALL.mkdir(mode=0o700, parents=True, exist_ok=True)
    for name in MOD_FILES:
        if (SOURCE / name).resolve() != (INSTALL / name).resolve():
            atomic_write(INSTALL / name, (SOURCE / name).read_bytes())
    save_runtime(target, before, prune=False)
    DESKTOP.parent.mkdir(parents=True, exist_ok=True)
    atomic_write(DESKTOP, desktop.encode())
    print('Installed. Fully quit ChatGPT, then open ChatGPT from the applications menu.')


def atomic_write(path, content):
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(content)
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


@contextmanager
def locked():
    import fcntl
    lock_dir = Path(os.environ.get('XDG_RUNTIME_DIR') or '/tmp')
    with (lock_dir / f'codex-sidebar-colours-{os.getuid()}.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def read_state(name):
    try:
        meta = json.loads((INSTALL / name).read_text(encoding='utf-8'))
        return meta if isinstance(meta, dict) else {}
    except (OSError, ValueError):
        return {}


def launch_runtime():
    before = signature()
    meta = read_state('runtime.json')
    if meta.get('system') == before and isinstance(meta.get('path'), str):
        target = Path(meta['path'])
        if (target.parent == CACHE and target.name.startswith('runtime-' + revision_for(before) + '-')
                and valid_runtime(target)):
            try_prune(on_launch=True)
            return target
    revision = revision_for(before)
    previous = read_state('unsupported.json')
    if previous.get('revision') == revision:
        raise ValueError(previous['reason'])
    try:
        target = runtime_for(before)
    except (ValueError, LookupError, TypeError, AttributeError, struct.error) as error:
        if signature() == before:
            atomic_write(INSTALL / 'unsupported.json',
                         json.dumps({'revision': revision, 'reason': str(error),
                                     'compatibility': getattr(error, 'report', None)}).encode())
        raise
    save_runtime(target, before)
    return target


def exec_runtime(exe, args):
    # Ubuntu's AppArmor grants user namespaces by executable path. On hosts where
    # a copied executable lacks that grant, Chromium can use a system-owned SUID
    # sandbox helper. This is a standard Chromium sandbox, never a sandbox bypass.
    for path in [SYSTEM / 'chrome-sandbox', Path('/opt/google/chrome/chrome-sandbox'),
                 Path('/usr/lib/chromium/chrome-sandbox')]:
        if path.is_file():
            info = path.stat()
            if info.st_uid == 0 and info.st_mode & stat.S_ISUID and not info.st_mode & 0o022:
                os.environ['CHROME_DEVEL_SANDBOX'] = str(path)
                break
    os.execv(exe, [str(exe), *args])


def launch(args):
    try:
        with locked():
            # flock's descriptor is close-on-exec. Another rebuild can safely
            # inspect /proc once the selected executable has started.
            exec_runtime(launch_runtime() / 'ChatGPT', args)
    except Exception as error:  # Any failure to prepare the patched copy opens the stock app.
        warn = f'Opening the system app. The mods could not be applied: {error}'
        print(warn, file=sys.stderr)
        if shutil.which('notify-send'):
            try:
                subprocess.Popen(['notify-send', 'Codex desktop mods', warn],
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except OSError:
                pass
        os.execv(SYSTEM / 'ChatGPT', ['ChatGPT', *args])



def uninstall():
    if DESKTOP.is_file() and MARKER in DESKTOP.read_text(encoding='utf-8').splitlines():
        DESKTOP.unlink()
    for p in (CACHE, INSTALL):
        if p.is_dir():
            shutil.rmtree(p)
    print('Removed the colour mod. Reopen ChatGPT from the applications menu.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=['install', 'launch', 'uninstall'])
    args, extra = parser.parse_known_args()
    if args.operation == 'launch':
        launch(extra)
    else:
        if extra:
            parser.error('Unexpected arguments')
        with locked():
            (install if args.operation == 'install' else uninstall)()


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as error:
        sys.exit(str(error))
