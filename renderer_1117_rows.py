"""Sidebar thread rows and persisted preferences for desktop build 26.1117.41037."""

from renderer_updates import swap


from mod_assets import asset_text

PREFS = '364313.d749d31da5.js'
ROW = '545555.973f2fcb8d.js'
ENTRIES = '175259.3a81dd9db4.js'
SIDEBAR = '881612.1334f4e5b6.js'
CHUNKS = {PREFS, ROW, ENTRIES, SIDEBAR}


def preferences(text, source):
    start = 'kpIY:(function(e,t,n){'
    js = '\n'.join(asset_text(source, name) for name in
                   ('sidebar-views.js', 'chat-word-animation.js', 'sidebar-colours.js'))
    return swap(text, start, start + """
        let cscInstance;
        n.d(t, {sidebarColours: () => cscGet});
        function cscGet() {
            return cscInstance ??= createSidebarColours({
                preferencesReady: t.Uz,
                getPreference: t.TB,
                setPreference: t.jx,
                preferenceKeys: t.b9,
                watchPreferencePrefix: t.Gk,
                readProjectPage: args => n("YCbu").Pb(args)
            });
        }
    """ + js + '\n')


def row(text):
    start = 'Bd42:(function(e,l,n){'
    text = swap(text, start, start + """
        function useSidebarColours(active, attrs, props) {
            const hooks = n("qmMi"), react = n("zd8w");
            const key = active ? attrs?.["data-app-action-sidebar-thread-id"] : null;
            const group = hooks._U(key ? n("QGyr").T8 : null, key);
            const owner = group?.projectId;
            const projects = hooks.Ul(owner ? n("ndjw").Gv : null);
            const account = hooks.Ul(owner ? n("WVuR").d : null);
            const linked = owner && n("gLQa")._z(owner, projects, account);
            const id = key?.startsWith("local:") ? key.slice(6) : null;
            const server = hooks._U(id ? n("V3rO").ic : null, id);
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
    text = swap(text, 'nj="sidebar"===ng||nw||nb,', 'nj="sidebar"===ng||nw||nb,cscAttrs=useSidebarColours(nj,l5,e),')
    # React Compiler caches the JSX element. Invalidate it when a native
    # selector changes ownership or when a pending thread receives its ID.
    text = swap(text, 'eQ=(0,i.c)(491)', 'eQ=(0,i.c)(492)')
    text = swap(text, 'eQ[417]!==lm', 'eQ[491]!==cscAttrs||eQ[417]!==lm')
    text = swap(text, 'eQ[417]=lm', 'eQ[491]=cscAttrs,eQ[417]=lm')
    text = swap(text, '{...l5,ref:eZ,className:ed,', '{...l5,...cscAttrs,ref:eZ,className:ed,')
    return swap(text, 'className:Z,dir:"auto",children:x', 'className:Z,dir:"auto","data-csc-chat-label":"",children:x')


def entries(text):
    # The two pending entry components accept individual sidebar attributes.
    # The materialized local row already spreads its native attributes.
    for host, key, title, stamp in [
        ('n.hostId', 'i', 'n.label', 'n.createdAt'),
        ('i.hostId', 'e.key', 'i.title', 'e.at??i.task?.createdAt'),
    ]:
        attrs = (f'c.rW.sidebarThreadRow({{active:eC,hostId:{host},id:{key},kind:"local",'
                 f'pinned:ey,selected:eb,title:{title}}})')
        text = swap(text, 'dataAttributes:' + attrs, f'dataAttributes:{{...{attrs},"data-csc-updated":{stamp}}}')

    attrs = ('...c.rW.sidebarThreadRow({active:eC,hostId:h,id:l,kind:"local",'
             'pinned:ey,selected:eb,title:void 0})')
    text = swap(text, attrs, attrs + ',"data-csc-updated":tI?.updatedAtMs??o?.updatedAt??d??e.at,'
                '"data-csc-fork-id":a,"data-csc-fork-host":h,"data-csc-fork-parent":o?.forkedFromId??tI?.forkedFromId')
    text = swap(text, 'ep=(0,i.c)(151)', 'ep=(0,i.c)(152)')
    text = swap(text, 'ep[119]!==tI?.updatedAtMs', 'ep[151]!==tI?.forkedFromId||ep[119]!==tI?.updatedAtMs')
    return swap(text, 'ep[119]=tI?.updatedAtMs', 'ep[151]=tI?.forkedFromId,ep[119]=tI?.updatedAtMs')


def patch(name, text, source, pet_assets):
    if name == PREFS:
        return preferences(text, source)
    if name == ROW:
        return row(text)
    if name == ENTRIES:
        return entries(text)
    if name == SIDEBAR:
        # Mount listeners and saved views even when every sidebar group is empty.
        # The component shadows its module loader; keep the callback in factory scope.
        start = 'function pZ(e){let t,n,a,l,s,p,h,g,m=(0,i.c)(45)'
        return swap(text, start,
                    'function cscSidebarMounted(){n("kpIY").sidebarColours()}'
                    'function pZ(e){d.useEffect(cscSidebarMounted,[]);let t,n,a,l,s,p,h,g,m=(0,i.c)(45)')
    return text
