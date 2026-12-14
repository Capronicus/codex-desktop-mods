"""Linux 26.1209 sidebar rows, local menu and sidebar startup."""
from renderer_updates import swap
from renderer_1201_rows import preferences

PREFS = '897228.632c8444fa.js'
ROW = '510451.b4b4995802.js'
SECOND_ROW = '396686.2af8afffd0.js'
ENTRIES = '30084.4465d3da80.js'
SIDEBAR = '925098.579bf446a9.js'
CHUNKS = {PREFS, ROW, SECOND_ROW, ENTRIES, SIDEBAR}


def chat_menu(text):
    header = 'eQ5p:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    text = swap(text, 'threadKey:x}){if(b.length<2)return t;',
                'threadKey:x}){const csc=cscMenu();if(b.length<2)return '
                '[csc.menuItem("chat",x),...csc.actionItems("chat",x),...t];')
    return swap(text, '}]}),k=t.find(e=>"archive-thread"===e.id',
                '}]}).concat(csc.moveItems(b)),k=t.find(e=>"archive-thread"===e.id')


def row(text, alternate):
    # Both lazy entry paths contain a copy of the same row factory. Either
    # one may register first. The compiler chose different cache variables.
    if alternate:
        header, cache, compiler = 'cSic(e,t,n){', 'e3', 'i'
        active, preview, ref, style, label = 'nx', 'tx', 'e2', 'ej', 'Z'
    else:
        header, cache, compiler = 'cSic:(function(e,t,n){', 'e2', 'r'
        active, preview, ref, style, label = 'np', 'tp', 'e3', 'eI', 'F'
    text = swap(text, header, header + """
        function useSidebarColours(active, attrs, props) {
            const hooks = n("fo2r"), react = n("AApV");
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
    match = active + '="sidebar"===nm,'
    text = swap(text, match, match + f'cscAttrs=useSidebarColours({active},t4,e),')
    alloc = f'{cache}=(0,{compiler}.c)'
    text = swap(text, alloc + '(442)', alloc + '(443)')
    check = f'{cache}[367]!=={preview}'
    store = f'{cache}[367]={preview}'
    text = swap(text, check, f'{cache}[442]!==cscAttrs||' + check)
    text = swap(text, store, f'{cache}[442]=cscAttrs,' + store)
    spread = '{...t4,ref:' + ref + ',className:' + style + ','
    text = swap(text, spread, spread.replace('...t4,', '...t4,...cscAttrs,'))
    title = 'className:' + label + ',dir:"auto",children:d'
    return swap(text, title, title.replace('children:', '"data-csc-chat-label":"",children:'))


def entries(text):
    for host, key, title, stamp in [
        ('n.hostId', 'a', 'n.label', 'n.createdAt'),
        ('a.hostId', 'e.key', 'a.title', 'e.at??a.task?.createdAt'),
    ]:
        attrs = (f'h.rW.sidebarThreadRow({{active:eR,hostId:{host},id:{key},kind:"local",'
                 f'pinned:ta,selected:tr,title:{title}}})')
        text = swap(text, 'dataAttributes:' + attrs, f'dataAttributes:{{...{attrs},"data-csc-updated":{stamp}}}')
    attrs = ('...h.rW.sidebarThreadRow({active:eR,hostId:u,id:o,kind:"local",'
             'pinned:ta,selected:tr,title:void 0})')
    text = swap(text, attrs, attrs + ',"data-csc-updated":tN?.updatedAtMs??l?.updatedAt??c??e.at,'
                '"data-csc-fork-id":i,"data-csc-fork-host":u,"data-csc-fork-parent":l?.forkedFromId??tN?.forkedFromId')
    text = swap(text, 'ex=(0,a.c)(145)', 'ex=(0,a.c)(146)')
    text = swap(text, 'ex[117]!==tN?.updatedAtMs', 'ex[145]!==tN?.forkedFromId||ex[117]!==tN?.updatedAtMs')
    return swap(text, 'ex[117]=tN?.updatedAtMs', 'ex[145]=tN?.forkedFromId,ex[117]=tN?.updatedAtMs')


def patch(name, text, source, pet_assets):
    if name == PREFS:
        return preferences(text, source)
    if name in (ROW, SECOND_ROW):
        return row(text, name == SECOND_ROW)
    if name == ENTRIES:
        return entries(text)
    if name == SIDEBAR:
        start = 'function m7(e){let t,n,a,l,s,o,u,h,f,m,g,v,y,b,I,_,S,w,C,E,j,P,k,O,T,R,M,N,L,D,U,F,B,q,G,K,V,z,W,H,$,X,Z,Q,J,ee,en,ea,er=(0,i.c)(179)'
        return swap(text, start, 'function cscSidebarMounted(){n("kpIY").sidebarColours()}' +
                    start.replace('{let ', '{d.useEffect(cscSidebarMounted,[]);let '))
    raise ValueError('Unknown sidebar chunk ' + name)
