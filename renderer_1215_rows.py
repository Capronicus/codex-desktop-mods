"""Linux and Windows 26.1215 sidebar rows, local menu and sidebar startup."""
from mod_assets import asset_text
from renderer_updates import swap

PREFS = '245081.7606fb6e77.js'
ROW = '948336.1647b88045.js'
SECOND_ROW = '149610.4569c45ad9.js'
ENTRIES = ROW  # Z5Uo and the primary cSic component now ship in one chunk.
SIDEBAR = '542412.5cddeb7b56.js'
CHUNKS = {PREFS, ROW, SECOND_ROW, SIDEBAR}


def sidebar_header(text):
    # The two reviewed 26.1215 packages differ in the sidebar factory ID.
    windows = 'JeTn:(function(e,t,n){'
    return windows if windows in text else 'jvWi:(function(e,t,n){'


def preferences(text, source):
    start = 'kpIY:(function(e,t,n){'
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
                readProjectPage: args => n("YCbu").P(args)
            });
        }
    """ + js + '\n')


def chat_menu(text):
    header = 'CTkl:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    text = swap(text, 'threadKey:y}){if(x.length<2)return t;',
                'threadKey:y}){const csc=cscMenu();if(x.length<2)return '
                '[csc.menuItem("chat",y),...csc.actionItems("chat",y),...t];')
    return swap(text, '}]}),j=t.find(e=>"archive-thread"===e.id',
                '}]}).concat(csc.moveItems(x)),j=t.find(e=>"archive-thread"===e.id')


def row(text, alternate):
    # Either factory can register first, depending on the initial route.
    if alternate:
        header, cache, compiler = 'cSic(e,t,n){', 'eX', 'a'
        variant, attrs, jsx, title = 'nr', 'tZ', 'i', 'e0'
    else:
        header, cache, compiler = 'cSic:(function(e,t,n){', 'eJ', 'i'
        variant, attrs, jsx, title = 'ns', 't$', 'r', 'e1'
    text = swap(text, header, header + """
        function useSidebarColours(active, attrs, props) {
            const hooks = n("fo2r"), react = n("PsLZ");
            const key = active ? attrs?.["data-app-action-sidebar-thread-id"] : null;
            const group = hooks._(key ? n("QGyr").k : null, key);
            const owner = group?.projectId;
            const projects = hooks.y(owner ? n("ndjw").G : null);
            const account = hooks.y(owner ? n("WVuR").d : null);
            const linked = owner && n("gLQa")._(owner, projects, account);
            const id = key?.startsWith("local:") ? key.slice(6) : null;
            const server = hooks._(id ? n("V3rO")._ : null, id);
            const stable = server ? "local:" + server : key ?? props.cscId;
            const pending = key ?? props.cscPending;
            const csc = n("kpIY").sidebarColours();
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
    match = f'nc="sidebar"==={variant},'
    text = swap(text, match, match + f'cscAttrs=useSidebarColours(nc,{attrs},e),')
    # The outer row is memoized separately from its title. Invalidate the
    # cached element when a pending ID resolves or project ownership changes.
    alloc = f'{cache}=(0,{compiler}.c)'
    text = swap(text, alloc + '(276)', alloc + '(277)')
    check = f'{cache}[222]!=={attrs}'
    store = f'{cache}[222]={attrs}'
    text = swap(text, check, f'{cache}[276]!==cscAttrs||' + check)
    text = swap(text, store, f'{cache}[276]=cscAttrs,' + store)
    spread = f'...{attrs},"data-codex-escape-boundary":'
    text = swap(text, spread, f'...{attrs},...cscAttrs,"data-codex-escape-boundary":')
    # The compiled native title accepts only its own fixed bindings. Use a
    # layout-neutral wrapper there, and mark the original span in the JSX path.
    native = f'(0,{jsx}.jsx)(nu.RowTitle,{{title:{title},...n,textClassName:t}})'
    text = swap(text, native, f'(0,{jsx}.jsx)("span",{{className:"contents","data-csc-chat-label":"",children:{native}}})')
    label = f'className:t,dir:"auto",children:(0,{jsx}.jsx)'
    return swap(text, label, label.replace('children:', '"data-csc-chat-label":"",children:'))


def entries(text):
    for host, key, title, stamp in [
        ('n.hostId', 'i', 'n.label', 'n.createdAt'),
        ('i.hostId', 'e.key', 'i.title', 'e.at??i.task?.createdAt'),
    ]:
        attrs = (f'h.r.sidebarThreadRow({{active:eA,hostId:{host},id:{key},kind:"local",'
                 f'pinned:tn,selected:tt,title:{title}}})')
        text = swap(text, 'dataAttributes:' + attrs, f'dataAttributes:{{...{attrs},"data-csc-updated":{stamp}}}')
    attrs = ('...h.r.sidebarThreadRow({active:eA,hostId:u,id:o,kind:"local",'
             'pinned:tn,selected:tt,title:void 0})')
    text = swap(text, attrs, attrs + ',"data-csc-updated":tT?.updatedAtMs??l?.updatedAt??c??e.at,'
                '"data-csc-fork-id":a,"data-csc-fork-host":u,"data-csc-fork-parent":l?.forkedFromId??tT?.forkedFromId')
    text = swap(text, 'ex=(0,i.c)(136)', 'ex=(0,i.c)(137)')
    text = swap(text, 'ex[108]!==tT?.updatedAtMs', 'ex[136]!==tT?.forkedFromId||ex[108]!==tT?.updatedAtMs')
    return swap(text, 'ex[108]=tT?.updatedAtMs', 'ex[136]=tT?.forkedFromId,ex[108]=tT?.updatedAtMs')


def patch(name, text, source, pet_assets):
    if name == PREFS:
        return preferences(text, source)
    if name == ROW:
        return entries(row(text, False))
    if name == SECOND_ROW:
        return row(text, True)
    if name == SIDEBAR:
        name = 'vs' if sidebar_header(text).startswith('JeTn:') else 'vr'
        start = 'function ' + name + '(e){let t,n,i,d,u,h=(0,r.c)(12),{contextualNavigation:f}=e'
        return swap(text, start, 'function cscSidebarMounted(){n("kpIY").sidebarColours()}' +
                    start.replace('{let ', '{c.useEffect(cscSidebarMounted,[]);let '))
    raise ValueError('Unknown sidebar chunk ' + name)
