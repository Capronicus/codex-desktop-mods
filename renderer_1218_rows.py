"""Linux and Store 26.1218 sidebar rows, local menu and sidebar startup."""
from mod_assets import asset_text
from renderer_updates import swap

PREFS = '182679.1133edd125.js'
ROW = '509236.83f99fbcdc.js'
ENTRIES = '652773.d341e6b571.js'
SIDEBAR = '116919.ac21b963d0.js'
CHUNKS = {PREFS, ROW, ENTRIES, SIDEBAR}


def sidebar_binding(text):
    # The same two pinned builds share the row code, but the Store's
    # sidebar factory and mounting function have different names.
    bindings = [('MhBV:(function(e,t,n){', 'vr'), ('RSO8:(function(e,t,n){', 'vs')]
    found = [(header, mount) for header, mount in bindings if header in text]
    if len(found) != 1:
        raise ValueError('Unrecognised 26.1218 sidebar factory')
    return found[0]


def preferences(text, source):
    start = 'tslf:(function(e,t,n){'
    js = '\n'.join(asset_text(source, name) for name in
                   ('sidebar-views.js', 'chat-word-animation.js', 'sidebar-colours.js'))
    return swap(text, start, start + """
        let cscInstance;
        n.d(t, {sidebarColours: () => cscGet});
        function cscGet() {
            return cscInstance ??= createSidebarColours({
                preferencesReady: t.U,
                getPreference: t.T,
                setPreference: t.j,
                preferenceKeys: t.u,
                watchPreferencePrefix: t.G,
                readProjectPage: args => n("FKuQ").P(args)
            });
        }
    """ + js + '\n')


def chat_menu(text):
    header = 'h95v:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("tslf").sidebarColours();')
    text = swap(text, 'threadKey:b}){if(y.length<2)return t;',
                'threadKey:b}){const csc=cscMenu();if(y.length<2)return '
                '[csc.menuItem("chat",b),...csc.actionItems("chat",b),...t];')
    return swap(text, '}]}),E=t.find(e=>"archive-thread"===e.id',
                '}]}).concat(csc.moveItems(y)),E=t.find(e=>"archive-thread"===e.id')


def row(text):
    # This build ships a single row factory and one JSX title path.
    header = 'PSwL:(function(e,t,n){'
    text = swap(text, header, header + """
        function useSidebarColours(active, attrs, props) {
            const hooks = n("KQsa"), react = n("PsLZ");
            const key = active ? attrs?.["data-app-action-sidebar-thread-id"] : null;
            const group = hooks._(key ? n("YaWm").k : null, key);
            const owner = group?.projectId;
            const projects = hooks.y(owner ? n("wEbs").G : null);
            const account = hooks.y(owner ? n("E8xr").d : null);
            const linked = owner && n("iJa4")._(owner, projects, account);
            const id = key?.startsWith("local:") ? key.slice(6) : null;
            const server = hooks._(id ? n("warl")._ : null, id);
            const stable = server ? "local:" + server : key ?? props.cscId;
            const pending = key ?? props.cscPending;
            const csc = n("tslf").sidebarColours();
            react.useEffect(() => { if (active) csc.migrate(pending, stable); },
                [active, pending, stable, csc]);
            const project = linked || owner || props.cscOwner;
            const pinned = props.cscPinned || undefined;
            const day = csc.activityDay(attrs?.["data-csc-updated"] ?? props.cscUpdated);
            return react.useMemo(() => active ? {
                "data-csc-chat-key": stable, "data-csc-owner": project,
                "data-csc-cloud-pinned": pinned, "data-csc-activity-day": day
            } : undefined, [active, stable, project, pinned, day]);
        }
    """)
    match = 'nt="sidebar"===t9,'
    text = swap(text, match, match + 'cscAttrs=useSidebarColours(nt,tK,e),')
    # A resolved server ID, a project move or a changed activity date must
    # invalidate the outer element even if React reused the native attributes.
    text = swap(text, 'eH=(0,i.c)(230)', 'eH=(0,i.c)(231)')
    text = swap(text, 'eH[175]!==tK', 'eH[230]!==cscAttrs||eH[175]!==tK')
    text = swap(text, 'eH[175]=tK', 'eH[230]=cscAttrs,eH[175]=tK')
    spread = '...tK,"data-codex-escape-boundary":'
    text = swap(text, spread, '...tK,...cscAttrs,"data-codex-escape-boundary":')
    label = 'dir:"auto",children:(0,r.jsx)(h.k,{children:e$})'
    return swap(text, label, '"data-csc-chat-label":"",' + label)


def entries(text):
    for host, key, title, stamp in [
        ('n.hostId', 'a', 'n.label', 'n.createdAt'),
        ('a.hostId', 'e.key', 'a.title', 'e.at??a.task?.createdAt'),
    ]:
        attrs = (f'h.r.sidebarThreadRow({{active:eP,hostId:{host},id:{key},kind:"local",'
                 f'pinned:tr,selected:tn,title:{title}}})')
        text = swap(text, 'dataAttributes:' + attrs, f'dataAttributes:{{...{attrs},"data-csc-updated":{stamp}}}')
    attrs = ('...h.r.sidebarThreadRow({active:eP,hostId:u,id:l,kind:"local",'
             'pinned:tr,selected:tn,title:void 0})')
    text = swap(text, attrs, attrs + ',"data-csc-updated":tK?.updatedAtMs??i?.updatedAt??c??e.at,'
                '"data-csc-fork-id":o,"data-csc-fork-host":u,"data-csc-fork-parent":i?.forkedFromId??tK?.forkedFromId')
    text = swap(text, 'ey=(0,a.c)(137)', 'ey=(0,a.c)(138)')
    text = swap(text, 'ey[108]!==tK?.updatedAtMs', 'ey[137]!==tK?.forkedFromId||ey[108]!==tK?.updatedAtMs')
    return swap(text, 'ey[108]=tK?.updatedAtMs', 'ey[137]=tK?.forkedFromId,ey[108]=tK?.updatedAtMs')


def patch(name, text, source, pet_assets):
    if name == PREFS:
        return preferences(text, source)
    if name == ROW:
        return row(text)
    if name == ENTRIES:
        return entries(text)
    if name == SIDEBAR:
        _, mount = sidebar_binding(text)
        start = 'function ' + mount + '(e){let t,n,a,s=(0,i.c)(8),{contextualNavigation:u}=e'
        return swap(text, start, 'function cscSidebarMounted(){n("tslf").sidebarColours()}' +
                    start.replace('{let ', '{d.useEffect(cscSidebarMounted,[]);let '))
    raise ValueError('Unknown sidebar chunk ' + name)
