"""Linux and Store desktop 26.1218 project menus and ChatGPT sidebar rows."""
from renderer_1218_rows import sidebar_binding
from renderer_updates import swap

SIDEBAR = '116919.ac21b963d0.js'
CHATGPT_MENU = '441454.9752b3e5d7.js'
CHUNKS = {SIDEBAR, CHATGPT_MENU}


def menu_helper(text, header):
    return swap(text, header, header + 'const cscMenu=()=>n("tslf").sidebarColours();')


def cloud_menu(text):
    text = menu_helper(text, 'WTEA:(function(e,t,n){')
    return swap(text, 'return x.j(ej).map(t=>j.d(e,t))',
                'const items=x.j(ej).map(t=>j.d(e,t));'
                'if("sidebar"===t.surface&&et)items.unshift('
                'cscMenu().menuItem("chat","chatgpt:conversation:"+et));return items')


def local_projects(text):
    text = swap(text, 'actions:h,icon:p,label:l}),m[20]=l',
                'actions:h,icon:p,label:(0,r.jsx)("span",{"data-csc-project-label":"",'
                'children:l})}),m[20]=l')
    text = menu_helper(text, sidebar_binding(text)[0])
    # Pass the ID into the menu builder. Its local t holds section items.
    start = ']}({archiveEnabled:lu.o(e.get,r),removeEnabled:'
    text = swap(text, start, start.replace('archiveEnabled:', 'cscId:t.projectId,archiveEnabled:'))
    edit = ('{id:"edit-project",menuShortcut:"E",icon:tU.qy,message:h0[`${r}Settings`],'
            'selectAfterClose:!0,onSelect:e.onEdit},')
    return swap(text, edit, edit + 'cscMenu().menuItem("project",e.cscId),'
                '...cscMenu().actionItems("project",e.cscId),')


def linked_projects(text):
    group = '(0,r.jsx)(c0._,{expanded:tG,contentKey:tr,header:eM,children:eI})'
    text = swap(text, 'eN=' + group, 'eN=(0,r.jsx)("div",{"data-csc-project-group":tr,'
                'className:"contents",children:' + group + '})')
    text = menu_helper(text, 'Ta9A:(function(e,t,n){')
    # The menu now builds separate primary, organization and delete groups.
    primary = 'd.G({primary:[...v,...g],"project-organization":y,'
    return swap(text, primary, 'd.G({primary:[cscMenu().menuItem("project",C.gizmo.id),'
                '...cscMenu().actionItems("project",C.gizmo.id,a),...v,...g],"project-organization":y,')


def cloud_chat_rows(text):
    # The native cache tracks pin changes. Track both conversation IDs, the
    # owning project and the native recency timestamp in the new slots.
    text = swap(text, '$=(0,i.c)(201),{inlineRename:Z,appIndicator:Y',
                '$=(0,i.c)(205),{inlineRename:Z,appIndicator:Y')
    start = '$[156]!==eR||$[157]!==ed'
    text = swap(text, start,
                '$[201]!==eE||$[202]!==ef||$[203]!==(eo??eB)||$[204]!==eM||' + start)
    text = swap(text, 'hd,{ref:eb,isPinned:eq,dataAttributes:k,floatStatusIconsEnd:!0,',
                'hd,{cscId:(eE??ef)?"chatgpt:conversation:"+(eE??ef):undefined,'
                'cscPending:ef?"chatgpt:conversation:"+ef:undefined,cscOwner:eo??eB,'
                'cscPinned:eq,cscUpdated:eM,ref:eb,isPinned:eq,dataAttributes:k,floatStatusIconsEnd:!0,')
    end = '$[182]=eI,$[183]=q):q=$[183]'
    return swap(text, end, '$[201]=eE,$[202]=ef,$[203]=eo??eB,$[204]=eM,' + end)
