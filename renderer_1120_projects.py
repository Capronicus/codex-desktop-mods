"""Desktop 26.1120.50957 project rows, project menus and ChatGPT sidebar chats."""
from renderer_updates import swap

SIDEBAR = '881612.1334f4e5b6.js'
CHATGPT_MENU = '214301.d32e4b0ede.js'
CHUNKS = {SIDEBAR, CHATGPT_MENU}


def cloud_menu(text, header):
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    order = 'W' if header == 'FljZ(e,t,n){' else 'V'
    return swap(text, 'ea=[...'+order+'.toReversed(),',
                'ea=[...("sidebar"===t.surface&&t.conversationId?'
                '[cscMenu().menuItem("chat","chatgpt:conversation:"+t.conversationId)]:[]),...'+order+'.toReversed(),')


def local_projects(text):
    text = swap(text, 'null==o?d:(0,a.jsx)("span",{className:o,children:d})',
                '(0,a.jsx)("span",{className:o,"data-csc-project-label":"",children:d})')
    header = 'y4KB:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    for project in ('I', 'x'):
        start = project + '.projectId,!1)});return ez({'
        text = swap(text, start, start + 'cscId:' + project + '.projectId,')
    start = 'function ez(e){let{isPinned:t,onPinnedChange:n,showProjectPinAction:a}'
    text = swap(text, start, start.replace('let{', 'let csc=cscMenu(),{'))
    edit = '{id:"edit-project",menuShortcut:"E",icon:eW.edit,message:eH.edit,selectAfterClose:!0,onSelect:d},'
    return swap(text, edit, edit + 'csc.menuItem("project",e.cscId),...csc.actionItems("project",e.cscId),')


def linked_projects(text):
    text = swap(text, 'sa.n,{ref:e4,linkedLocalProjectId:eR,',
                'sa.n,{ref:e4,cscProjectId:eM,linkedLocalProjectId:eR,')
    text = swap(text, 'className:"flex flex-col gap-px",children:(0,r.jsx)(ox._,{animateContentResize:!0,expanded:ta,contentKey:eM,',
                '"data-csc-project-group":eM,className:"flex flex-col gap-px",children:(0,r.jsx)(ox._,{animateContentResize:!0,expanded:ta,contentKey:eM,')
    header = 'fxfQ:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    # Other callers can open the linked menu without a cloud project ID.
    text = swap(text, 'I,_=(0,r.c)(61),{align:S,canDeleteProject:j',
                'I,cscId=e.cscProjectId,_=(0,r.c)(62),{align:S,canDeleteProject:j')
    start = '_[16]!==t){let e,a,r;if(n=[{id:z,message:V,icon:Q,onSelect:t}'
    return swap(text, start, '_[16]!==t||_[61]!==cscId){let e,a,r;const csc=cscMenu();_[61]=cscId;'
                'if(n=[...cscId?[csc.menuItem("project",cscId)]:[],'
                '...csc.actionItems("project",cscId??A,A),{id:z,message:V,icon:Q,onSelect:t}')


def cloud_chat_rows(text):
    # The native wrapper forwards these props to the same row as local chats.
    # Include every added prop in the compiled React element's memo dependencies.
    text = swap(text, 'V=(0,i.c)(192),{archiveGroup:Q,conversation:Z',
                'V=(0,i.c)(197),{archiveGroup:Q,conversation:Z')
    start = 'V[142]!==eP||V[143]!==ec'
    text = swap(text, start,
                'V[192]!==q||V[193]!==eh||V[194]!==(el??eW)||V[195]!==eQ||V[196]!==(eM??eL??eR)||' + start)
    text = swap(text, 'co,{ref:eT,dataAttributes:E,floatStatusIconsEnd:!0,',
                'co,{cscId:(q??eh)?"chatgpt:conversation:"+(q??eh):undefined,'
                'cscPending:eh?"chatgpt:conversation:"+eh:undefined,cscOwner:el??eW,'
                'cscPinned:eQ,cscUpdated:eM??eL??eR,ref:eT,dataAttributes:E,floatStatusIconsEnd:!0,')
    end = 'V[171]=eb,V[172]=B):B=V[172]'
    return swap(text, end, 'V[192]=q,V[193]=eh,V[194]=el??eW,V[195]=eQ,V[196]=eM??eL??eR,' + end)


def patch(name, text, source, pet_assets):
    if name == CHATGPT_MENU:
        return cloud_menu(text, 'FljZ(e,t,n){')
    if name != SIDEBAR:
        raise ValueError('Unexpected project renderer chunk ' + name)
    text = cloud_menu(text, 'FljZ:(function(e,t,n){')
    text = local_projects(text)
    text = linked_projects(text)
    return cloud_chat_rows(text)
