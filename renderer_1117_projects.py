"""Desktop 26.1117.41037 project rows, project menus and ChatGPT sidebar chats."""
from renderer_updates import swap

SIDEBAR = '881612.1334f4e5b6.js'
CHATGPT_MENU = '214301.d32e4b0ede.js'
CHUNKS = {SIDEBAR, CHATGPT_MENU}


def cloud_menu(text, header):
    # The sidebar returns before the native header menu groups are assembled.
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    start = 'if("sidebar"===t.surface)return[...q.toReversed(),'
    return swap(text, start, 'if("sidebar"===t.surface)return['
                '...t.conversationId?[cscMenu().menuItem("chat","chatgpt:conversation:"+t.conversationId)]:[],'
                '...q.toReversed(),')


def local_projects(text):
    text = swap(text, 'null==o?d:(0,a.jsx)("span",{className:o,children:d})',
                '(0,a.jsx)("span",{className:o,"data-csc-project-label":"",children:d})')
    header = 'y4KB:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    for project in ('C', 'I'):
        start = project + '.projectId,!1)});return eH({'
        text = swap(text, start, start + 'cscId:' + project + '.projectId,')
    start = 'function eH(e){let{isPinned:t,onPinnedChange:n,showProjectPinAction:a}'
    text = swap(text, start, start.replace('let{', 'let csc=cscMenu(),{'))
    edit = '{id:"edit-project",icon:ez.edit,message:eW.edit,selectAfterClose:!0,onSelect:d},'
    return swap(text, edit, edit + 'csc.menuItem("project",e.cscId),...csc.actionItems("project",e.cscId),')


def linked_projects(text):
    text = swap(text, 's0.n,{ref:e4,linkedLocalProjectId:eR,',
                's0.n,{ref:e4,cscProjectId:eL,linkedLocalProjectId:eR,')
    text = swap(text, 'className:"flex flex-col gap-px",children:(0,r.jsx)(sc._,{animateContentResize:!0,expanded:ta,contentKey:eL,',
                '"data-csc-project-group":eL,className:"flex flex-col gap-px",children:(0,r.jsx)(sc._,{animateContentResize:!0,expanded:ta,contentKey:eL,')
    header = 'fxfQ:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    # Other callers can open the linked menu without a cloud project ID.
    text = swap(text, 'C,y=(0,r.c)(61),{align:E,canDeleteProject:S',
                'C,cscId=e.cscProjectId,y=(0,r.c)(62),{align:E,canDeleteProject:S')
    start = 'y[16]!==t){let e,a,r;if(n=[{id:H,message:q,icon:V,onSelect:t}'
    return swap(text, start, 'y[16]!==t||y[61]!==cscId){let e,a,r;const csc=cscMenu();y[61]=cscId;'
                'if(n=[...cscId?[csc.menuItem("project",cscId)]:[],'
                '...csc.actionItems("project",cscId??A,A),{id:H,message:q,icon:V,onSelect:t}')


def cloud_chat_rows(text):
    # The native wrapper forwards these props to the same row as local chats.
    # Include every added prop in the compiled React element's memo dependencies.
    text = swap(text, 'q=(0,i.c)(192),{archiveGroup:V,conversation:Q',
                'q=(0,i.c)(197),{archiveGroup:V,conversation:Q')
    start = 'q[142]!==eP||q[143]!==ec'
    text = swap(text, start,
                'q[192]!==$||q[193]!==eh||q[194]!==(eo??ez)||q[195]!==eV||q[196]!==(ek??eR??eD)||' + start)
    text = swap(text, 'c2,{ref:eT,dataAttributes:j,floatStatusIconsEnd:!0,',
                'c2,{cscId:($??eh)?"chatgpt:conversation:"+($??eh):undefined,'
                'cscPending:eh?"chatgpt:conversation:"+eh:undefined,cscOwner:eo??ez,'
                'cscPinned:eV,cscUpdated:ek??eR??eD,ref:eT,dataAttributes:j,floatStatusIconsEnd:!0,')
    end = 'q[171]=eb,q[172]=B):B=q[172]'
    return swap(text, end, 'q[192]=$,q[193]=eh,q[194]=eo??ez,q[195]=eV,q[196]=ek??eR??eD,' + end)


def patch(name, text, source, pet_assets):
    if name == CHATGPT_MENU:
        return cloud_menu(text, 'FljZ(e,t,n){')
    if name != SIDEBAR:
        raise ValueError('Unexpected project renderer chunk ' + name)
    text = cloud_menu(text, 'FljZ:(function(e,t,n){')
    text = local_projects(text)
    text = linked_projects(text)
    return cloud_chat_rows(text)
