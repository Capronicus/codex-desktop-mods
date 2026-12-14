"""Desktop 26.1209.41427 section menus, pet and transcript adapters."""
import json

from renderer_updates import add_pet_controls, section_colour_action, swap

SECTIONS = '925098.579bf446a9.js'
SHELL = '925098.579bf446a9.js'
PET_MENU = '962706.9224023523.js'
LOCAL_TRANSCRIPT = '352772.4e223101e9.js'
CLOUD_TRANSCRIPT = '851600.c1ea48a136.js'
CHUNKS = {SECTIONS, SHELL, PET_MENU, LOCAL_TRANSCRIPT, CLOUD_TRANSCRIPT}


def connect_links(text):
    ready = '(0,eO.setAppServices)(await eO.appHost.services),'
    return swap(text, ready, ready +
                'window.localChatDetails?.onOpenLink(async url=>{await eO.appServices.desktopWindow.openLink({url})}),')


def sections(text, helper):
    menu = '{id:"section-chat-actions-separator",type:"separator"}'
    text = swap(text, menu, section_colour_action('A') + menu)
    # Use the section component's existing React and ReactDOM imports. Its
    # drop container and memoized child remain in the native component tree.
    start = 'function pQ(e){let t,n,a,l,s,o,u=(0,i.c)(28)'
    text = swap(text, start, helper + '\n' + start)
    end = 'containerId:A,children:[l,s]}),u[24]=s,u[25]=A,u[26]=l,u[27]=o):o=u[27],o}function pJ'
    nested = ('window.localChatDetails?.subsectionParents?.[S.id]'
              '?d.createElement(cscNestedGroup,{React:d,portal:cscSectionPortal,'
              'section:S.id,parents:window.localChatDetails.subsectionParents[S.id]},o):o')
    return swap(text, end, end.replace(',o}function pJ', ',' + nested + '}'
                'function cscSectionPortal(child,host){return fe.createPortal(child,host)}function pJ'))


def layout(text, helper, pet_assets):
    # The desktop shell already imports the selection, open-state, data hooks
    # and dispatcher. Look up the sprite and local pet selector lazily.
    adapter = """
        function cscUseNativePet() {
          const open = O.Ul(ct.k);
          const selection = o7.WU();
          const id = selection.selectedAvatarId ?? selection.selectedAvatar.id;
          const local = O._U(n("l2C7").Zn, id).data;
          const cloud = O._U(o9.lc, id).pet;
          const avatars = n("SqlE");
          const avatar = avatars.i0(local && [local], cloud && [cloud]).find(pet => pet.id === id);
          return {overlayOpen:open, avatar, source:avatar && avatars.aN(avatar),
            sprite:n("ceT1").bH, assets:cscPetAssets,
            summon:()=>(0,n_.r)(m.appServices?.avatarOverlay?.toggle({open:true}))};
        }
    """
    start = 'function ca(){let e,t,n,a,r,i,l=(0,d.c)(11)'
    injected = helper + '\nconst cscPetAssets=' + json.dumps(pet_assets) + ';\n' + adapter
    text = swap(text, start, injected + start)
    return swap(text, '(0,h.useEffect)(cr,i),null}function cr(){(0,n_.r)(m.appServices?.avatarOverlay?.requestOpenState())}',
                '(0,h.useEffect)(cr,i),cscLayoutElement(h)}function cr(){(0,n_.r)(m.appServices?.avatarOverlay?.requestOpenState())}')


def cloud_transcript(text, helper):
    # The native compiler memoizes the wrapper by item and index. It also
    # needs conversationId when that wrapper subscribes to a message graph.
    start = 'function ci(e){let t,n,s,r,l=(0,i.c)(570),{dilEditDisclosure:'
    for old, new, count in [('g(Y,', '(0,c.i1)(er.u,', 1), ('get(Nr,', 'get(e_.Jv,', 1),
                            ('EP.useMemo', 'g.useMemo', 1),
                            ('=Z(chatDetailsCloudTimeSelector', '=c._U(chatDetailsCloudTimeSelector', 1),
                            ('$.', 'a.', 5)]:
        helper = swap(helper, old, new, count)
    text = swap(text, start, helper + '\n' + start.replace('(570)', '(571)'))
    old = 'l[10]!==R||l[11]!==z?(r=e=>(0,a.jsx)(sH,{item:z,index:R,children:e}),l[10]=R'
    new = ('l[570]!==j||l[10]!==R||l[11]!==z?(r=e=>(0,a.jsx)(sH,'
           '{item:z,index:R,children:withCloudChatTime(e,z,j)}),l[570]=j,l[10]=R')
    return swap(text, old, new)


def patch(name, text, source, pet_assets):
    if name == SECTIONS:
        return sections(text, (source / 'sidebar-nesting.js').read_text(encoding='utf-8'))
    if name == PET_MENU:
        updated = add_pet_controls(text.encode()).decode()
        if updated == text:
            raise ValueError('Unrecognised floating pet menu')
        return updated
    if name == LOCAL_TRANSCRIPT:
        start = 'let _=(0,h.memo)(function(e){let t,n,u,o,i=(0,l.c)(16)'
        helper = (source / 'chat-details.js').read_text(encoding='utf-8')
        text = swap(text, start, helper + '\n' + start)
        return swap(text, '"data-turn-key":s,children:u}', '"data-turn-key":s,children:withChatDetails(a,u,h,r)}')
    if name == CLOUD_TRANSCRIPT:
        return cloud_transcript(text, (source / 'chat-details-cloud.js').read_text(encoding='utf-8'))
    return text
