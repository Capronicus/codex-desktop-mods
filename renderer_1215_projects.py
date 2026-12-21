"""Project and ChatGPT sidebar hooks for desktop 26.1215.41732."""
from renderer_1215_rows import sidebar_header
from renderer_updates import swap

SIDEBAR = '542412.5cddeb7b56.js'
CHATGPT_MENU = '402250.6a00ee2bd4.js'
CHUNKS = {SIDEBAR, CHATGPT_MENU}


def menu_helper(text, header):
    return swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')


def cloud_menu(text):
    text = menu_helper(text, 'h0Ks:(function(e,t,n){')
    # Keep header actions and the native menu's group ordering intact.
    return swap(text, 'return C.j(ex).map(t=>x.d(e,t))',
                'const items=C.j(ex).map(t=>x.d(e,t));'
                'if("sidebar"===t.surface&&et)items.unshift('
                'cscMenu().menuItem("chat","chatgpt:conversation:"+et));return items')


def local_projects(text):
    text = swap(text, 'actions:p,icon:h,label:l}),m[20]=l',
                'actions:p,icon:h,label:(0,a.jsx)("span",{"data-csc-project-label":"",'
                'children:l})}),m[20]=l')
    text = menu_helper(text, sidebar_header(text))
    edit = ('{id:"edit-project",menuShortcut:"E",icon:eB.qy,message:uQ[`${r}Settings`],'
            'selectAfterClose:!0,onSelect:e.onEdit},')
    return swap(text, edit, edit + 'cscMenu().menuItem("project",g.projectId),'
                '...cscMenu().actionItems("project",g.projectId),')


def linked_projects(text):
    group = '(0,a.jsx)(cm._,{expanded:tF,contentKey:ta,header:eR,children:ey})'
    text = swap(text, 'eM=' + group, 'eM=(0,a.jsx)("div",{"data-csc-project-group":ta,'
                'className:"contents",children:' + group + '})')
    text = menu_helper(text, 'cZnT:(function(e,t,n){')
    # The menu now receives the full project. Its callback is already memoized
    # on Q and the primary items n, which are recomputed when the local link K changes.
    return swap(text, 'f=()=>[...n,...er(Q),...c]',
                'f=()=>{const csc=cscMenu(),id=Q.gizmo.id;return ['
                'csc.menuItem("project",id),...csc.actionItems("project",id,K),'
                '...n,...er(Q),...c]}')


def cloud_chat_rows(text):
    # The native row already tracks the pin state eW. Also invalidate it when
    # the server ID, provisional ID, project or activity timestamp changes.
    text = swap(text, 'V=(0,r.c)(193),{inlineRename:z,archiveGroup:X',
                'V=(0,r.c)(197),{inlineRename:z,archiveGroup:X')
    start = 'V[150]!==eA||V[151]!==el'
    text = swap(text, start,
                'V[193]!==eS||V[194]!==eu||V[195]!==(ei??eB)||V[196]!==eR||' + start)
    text = swap(text, 'ug,{ref:eg,isPinned:eW,dataAttributes:P,floatStatusIconsEnd:!0,',
                'ug,{cscId:(eS??eu)?"chatgpt:conversation:"+(eS??eu):undefined,'
                'cscPending:eu?"chatgpt:conversation:"+eu:undefined,cscOwner:ei??eB,'
                'cscPinned:eW,cscUpdated:eR,ref:eg,isPinned:eW,dataAttributes:P,floatStatusIconsEnd:!0,')
    end = 'V[174]=ey,V[175]=G):G=V[175]'
    return swap(text, end, 'V[193]=eS,V[194]=eu,V[195]=ei??eB,V[196]=eR,' + end)
