"""Project and ChatGPT sidebar hooks for desktop 26.1201.41126."""
from renderer_updates import swap

SIDEBAR = '938697.90e1a83b6b.js'
CHATGPT_MENU = '479426.bfcdab861c.js'
CHUNKS = {SIDEBAR, CHATGPT_MENU}


def cloud_menu(text, header='FljZ:(function(e,t,n){'):
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    return swap(text, 'ea=[...q.toReversed(),',
                'ea=[...("sidebar"===t.surface&&t.conversationId?'
                '[cscMenu().menuItem("chat","chatgpt:conversation:"+t.conversationId)]:[]),...q.toReversed(),')


def local_projects(text):
    text = swap(text, 'null==s?d:(0,a.jsx)("span",{className:s,children:d})',
                '(0,a.jsx)("span",{className:s,"data-csc-project-label":"",children:d})')
    header = 'NvPv:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    text = swap(text, 'return function(e){let{isPinned:t,onPinnedChange:n,showProjectPinAction:a}',
                'return function(e){let csc=cscMenu(),{isPinned:t,onPinnedChange:n,showProjectPinAction:a}')
    text = swap(text, '}({archiveEnabled:(0,ep.qO)(n).length>0,',
                '}({cscId:x.projectId,archiveEnabled:(0,ep.qO)(n).length>0,')
    edit = '{id:"edit-project",menuShortcut:"E",icon:eW.edit,message:eH.edit,selectAfterClose:!0,onSelect:d},'
    return swap(text, edit, edit + 'csc.menuItem("project",e.cscId),...csc.actionItems("project",e.cscId),')


def linked_projects(text):
    text = swap(text, 'hk.n,{ref:e0,linkedLocalProjectId:ek,',
                'hk.n,{ref:e0,cscProjectId:eO,linkedLocalProjectId:ek,')
    text = swap(text, 'className:"flex flex-col gap-px",children:(0,r.jsx)(u2._,{animateContentResize:!0,expanded:e9,contentKey:eO,',
                '"data-csc-project-group":eO,className:"flex flex-col gap-px",children:(0,r.jsx)(u2._,{animateContentResize:!0,expanded:e9,contentKey:eO,')
    header = 'fxfQ:(function(e,t,n){'
    text = swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')
    text = swap(text, 'x,S=(0,r.c)(61),{align:C,canDeleteProject:E',
                'x,cscId=e.cscProjectId,S=(0,r.c)(62),{align:C,canDeleteProject:E')
    start = 'S[16]!==t){let e,a,r;if(n=[{id:z,message:W,icon:H,onSelect:t}'
    return swap(text, start, 'S[16]!==t||S[61]!==cscId){let e,a,r;const csc=cscMenu();S[61]=cscId;'
                'if(n=[...cscId?[csc.menuItem("project",cscId)]:[],'
                '...csc.actionItems("project",cscId??j,j),{id:z,message:W,icon:H,onSelect:t}')


def cloud_chat_rows(text):
    text = swap(text, 'V=(0,i.c)(203),{inlineRename:q,archiveGroup:z',
                'V=(0,i.c)(208),{inlineRename:q,archiveGroup:z')
    start = 'V[151]!==eP||V[152]!==el'
    text = swap(text, start,
                'V[203]!==$||V[204]!==ed||V[205]!==(ea??eB)||V[206]!==ez||V[207]!==eL||' + start)
    text = swap(text, 'pN,{ref:eI,dataAttributes:E,floatStatusIconsEnd:!0,',
                'pN,{cscId:($??ed)?"chatgpt:conversation:"+($??ed):undefined,'
                'cscPending:ed?"chatgpt:conversation:"+ed:undefined,cscOwner:ea??eB,'
                'cscPinned:ez,cscUpdated:eL,ref:eI,dataAttributes:E,floatStatusIconsEnd:!0,')
    end = 'V[182]=em,V[183]=D):D=V[183]'
    return swap(text, end, 'V[203]=$,V[204]=ed,V[205]=ea??eB,V[206]=ez,V[207]=eL,' + end)
