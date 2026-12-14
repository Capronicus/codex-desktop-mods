"""Project and ChatGPT sidebar hooks for desktop 26.1209.41427."""
from renderer_updates import swap

SIDEBAR = '925098.579bf446a9.js'
CHATGPT_MENU = '27695.e14a894b18.js'
CHUNKS = {SIDEBAR, CHATGPT_MENU}


def menu_helper(text, header):
    return swap(text, header, header + 'const cscMenu=()=>n("kpIY").sidebarColours();')


def cloud_menu(text):
    text = menu_helper(text, 'h0Ks:(function(e,t,n){')
    return swap(text, 'if(!K)return[...X.toReversed(),',
                'if(!K)return[...("sidebar"===t.surface&&t.conversationId?'
                '[cscMenu().menuItem("chat","chatgpt:conversation:"+t.conversationId)]:[]),...X.toReversed(),')


def local_projects(text):
    text = swap(text, 'null==a?o:(0,r.jsx)("span",{className:a,children:o})',
                '(0,r.jsx)("span",{className:a,"data-csc-project-label":"",children:o})')
    text = menu_helper(text, 'xefq:(function(e,t,n){')
    edit = '{id:"edit-project",menuShortcut:"E",icon:n0.dqq,message:fk.edit,selectAfterClose:!0,onSelect:o},'
    return swap(text, edit, edit + 'cscMenu().menuItem("project",g.projectId),'
                '...cscMenu().actionItems("project",g.projectId),')


def linked_projects(text):
    text = swap(text, 'uH.n,{ref:e3,linkedLocalProjectId:eL,',
                'uH.n,{ref:e3,cscProjectId:eM,linkedLocalProjectId:eL,')
    # The new collapsible group no longer has a wrapper for the colour attribute.
    group = ('(0,r.jsx)(d8._,{animateContentResize:!0,expanded:ta,contentKey:eM,'
             'contentSpacing:"compact",header:et,children:q})')
    text = swap(text, 'ea=' + group, 'ea=(0,r.jsx)("div",{"data-csc-project-group":eM,'
                'className:"contents",children:' + group + '})')
    text = menu_helper(text, 'fxfQ:(function(e,t,n){')
    text = swap(text, 'x,I,_=(0,r.c)(63),{align:S,canDeleteProject:w',
                'x,I,cscId=e.cscProjectId,_=(0,r.c)(64),{align:S,canDeleteProject:w')
    start = '_[16]!==t){let e,a,r;if(n=[{id:V,message:z,icon:W,onSelect:t}'
    return swap(text, start, '_[16]!==t||_[63]!==cscId){let e,a,r;const csc=cscMenu();_[63]=cscId;'
                'if(n=[...cscId?[csc.menuItem("project",cscId)]:[],'
                '...csc.actionItems("project",cscId??j,j),{id:V,message:z,icon:W,onSelect:t}')


def cloud_chat_rows(text):
    text = swap(text, 'H=(0,i.c)(207),{inlineRename:$,archiveGroup:X',
                'H=(0,i.c)(212),{inlineRename:$,archiveGroup:X')
    start = 'H[161]!==eA||H[162]!==eo'
    text = swap(text, start,
                'H[207]!==eE||H[208]!==eh||H[209]!==(el??eF)||H[210]!==eG||H[211]!==eR||' + start)
    text = swap(text, 'hz,{ref:ey,dataAttributes:A,floatStatusIconsEnd:!0,',
                'hz,{cscId:(eE??eh)?"chatgpt:conversation:"+(eE??eh):undefined,'
                'cscPending:eh?"chatgpt:conversation:"+eh:undefined,cscOwner:el??eF,'
                'cscPinned:eG,cscUpdated:eR,ref:ey,dataAttributes:A,floatStatusIconsEnd:!0,')
    end = 'H[186]=ew,H[187]=q):q=H[187]'
    return swap(text, end, 'H[207]=eE,H[208]=eh,H[209]=el??eF,H[210]=eG,H[211]=eR,' + end)
