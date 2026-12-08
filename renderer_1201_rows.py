"""Sidebar thread rows and persisted preferences for desktop build 26.1201.41126."""

from renderer_updates import swap


from mod_assets import asset_text

PREFS = '766965.5c9c8179e0.js'
ROW = '838382.85da6b123f.js'
ENTRIES = '358928.96a46114dd.js'
SIDEBAR = '938697.90e1a83b6b.js'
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
    start = 'cSic:(function(e,l,n){'
    text = swap(text, start, start + """
        function useSidebarColours(active, attrs, props) {
            const hooks = n("Q840"), react = n("zd8w");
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
    text = swap(text, 'nw="sidebar"===nh||nb||ng,', 'nw="sidebar"===nh||nb||ng,cscAttrs=useSidebarColours(nw,l4,e),')
    # React Compiler caches the JSX element. Invalidate it when a native
    # selector changes ownership or when a pending thread receives its ID.
    text = swap(text, 'eQ=(0,i.c)(491)', 'eQ=(0,i.c)(492)')
    text = swap(text, 'eQ[413]!==lf', 'eQ[491]!==cscAttrs||eQ[413]!==lf')
    text = swap(text, 'eQ[413]=lf', 'eQ[491]=cscAttrs,eQ[413]=lf')
    text = swap(text, '{...l4,ref:eZ,className:ef,', '{...l4,...cscAttrs,ref:eZ,className:ef,')
    return swap(text, 'className:F,dir:"auto",children:u', 'className:F,dir:"auto","data-csc-chat-label":"",children:u')


def entries(text):
    # The two pending entry components accept individual sidebar attributes.
    # The materialized local row already spreads its native attributes.
    for host, key, title, stamp in [
        ('n.hostId', 'i', 'n.label', 'n.createdAt'),
        ('i.hostId', 'e.key', 'i.title', 'e.at??i.task?.createdAt'),
    ]:
        attrs = (f'c.rW.sidebarThreadRow({{active:eA,hostId:{host},id:{key},kind:"local",'
                 f'pinned:tl,selected:ta,title:{title}}})')
        text = swap(text, 'dataAttributes:' + attrs, f'dataAttributes:{{...{attrs},"data-csc-updated":{stamp}}}')

    attrs = ('...c.rW.sidebarThreadRow({active:eA,hostId:m,id:d,kind:"local",'
             'pinned:tl,selected:ta,title:void 0})')
    text = swap(text, attrs, attrs + ',"data-csc-updated":tB?.updatedAtMs??a?.updatedAt??h??e.at,'
                '"data-csc-fork-id":o,"data-csc-fork-host":m,"data-csc-fork-parent":a?.forkedFromId??tB?.forkedFromId')
    text = swap(text, 'ef=(0,i.c)(158)', 'ef=(0,i.c)(159)')
    text = swap(text, 'ef[123]!==tB?.updatedAtMs', 'ef[158]!==tB?.forkedFromId||ef[123]!==tB?.updatedAtMs')
    return swap(text, 'ef[123]=tB?.updatedAtMs', 'ef[158]=tB?.forkedFromId,ef[123]=tB?.updatedAtMs')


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
        start = 'function m1(e){let t,n,a,l,s,o,u,h,f,m,g,v,y,_,x,b,S,C,E,w,A,P,T,O,R,k,M,N,L,D,U,F,K,G,B,V,q,z,W,H,$,Y,X,Q,Z,J,et,en,ea=(0,i.c)(161)'
        return swap(text, start,
                    'function cscSidebarMounted(){n("kpIY").sidebarColours()}'
                    'function m1(e){d.useEffect(cscSidebarMounted,[]);let t,n,a,l,s,o,u,h,f,m,g,v,y,_,x,b,S,C,E,w,A,P,T,O,R,k,M,N,L,D,U,F,K,G,B,V,q,z,W,H,$,Y,X,Q,Z,J,et,en,ea=(0,i.c)(161)')
    return text
