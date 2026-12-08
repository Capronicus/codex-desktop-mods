"""Desktop 26.1201.41126 section menus, pet and transcript adapters."""
import json

from renderer_updates import add_pet_controls, section_colour_action, swap

SECTIONS = '938697.90e1a83b6b.js'
SHELL = '938697.90e1a83b6b.js'
PET_MENU = '479879.559aa6551d.js'
LOCAL_TRANSCRIPT = '391300.f7f19e9e85.js'
CLOUD_TRANSCRIPT = '367745.5a723ea0ce.js'
CHUNKS = {SECTIONS, SHELL, PET_MENU, LOCAL_TRANSCRIPT, CLOUD_TRANSCRIPT}


def sections(text, helper):
    menu = '{id:"section-chat-actions-separator",type:"separator"}'
    text = swap(text, menu, section_colour_action('j') + menu)
    # Use the section component's existing React and ReactDOM imports. Its
    # drop container and memoized child remain in the native component tree.
    start = 'function fF(e){let t,n,a,l,s,o,u=(0,i.c)(27)'
    text = swap(text, start, helper + '\n' + start)
    end = 'containerId:A,children:s}),u[24]=s,u[25]=A,u[26]=o):o=u[26],o}function fK'
    nested = ('window.localChatDetails?.subsectionParents?.[x.id]'
              '?d.createElement(cscNestedGroup,{React:d,portal:cscSectionPortal,'
              'section:x.id,parents:window.localChatDetails.subsectionParents[x.id]},o):o')
    # dp has its own "f" (sectionReorderDnd), so access ReactDOM in the outer scope.
    return swap(text, end, end.replace(',o}function fK', ',' + nested + '}'
                'function cscSectionPortal(child,host){return lX.createPortal(child,host)}function fK'))


def layout(text, helper, pet_assets):
    # The desktop shell already imports the selection, open-state, data hooks
    # and dispatcher. Look up the sprite and local pet selector lazily.
    adapter = """
        function cscUseNativePet() {
          const open = A.Ul(od.k);
          const selection = os.WU();
          const id = selection.selectedAvatarId ?? selection.selectedAvatar.id;
          const local = A._U(n("l2C7").Zn, id).data;
          const cloud = A._U(oc.lc, id).pet;
          const avatars = n("SqlE");
          const avatar = avatars.i0(local && [local], cloud && [cloud]).find(pet => pet.id === id);
          return {overlayOpen:open, avatar, source:avatar && avatars.aN(avatar),
            sprite:n("tVAd").bH, assets:cscPetAssets,
            summon:()=>nn.O1.dispatchMessage("avatar-overlay-open",{})};
        }
    """
    start = 'function oh(){let e,t,n,a,r,i,l=(0,u.c)(11)'
    injected = helper + '\nconst cscPetAssets=' + json.dumps(pet_assets) + ';\n' + adapter
    text = swap(text, start, injected + start)
    return swap(text, '(0,p.useEffect)(op,i),null}function op(){nn.O1.dispatchMessage("avatar-overlay-open-state-request"',
                '(0,p.useEffect)(op,i),cscLayoutElement(p)}function op(){nn.O1.dispatchMessage("avatar-overlay-open-state-request"')


def cloud_transcript(text, helper):
    # The native compiler memoizes the wrapper by item and index. It also
    # needs conversationId when that wrapper subscribes to a message graph.
    start = 'function oZ(e){let t,n,i,r,c=(0,s.c)(551),{dilEditDisclosure:'
    for old, new, count in [('g(Y,', '(0,o.i1)(X.u,', 1), ('get(Nr,', 'get(ec.Jv,', 1),
                            ('EP.useMemo', 'd.useMemo', 1),
                            ('=Z(chatDetailsCloudTimeSelector', '=o._U(chatDetailsCloudTimeSelector', 1),
                            ('$.', 'a.', 5)]:
        helper = swap(helper, old, new, count)
    text = swap(text, start, helper + '\n' + start.replace('(551)', '(552)'))
    old = 'c[10]!==R||c[11]!==z?(r=e=>(0,a.jsx)(iD,{item:z,index:R,children:e}),c[10]=R'
    new = ('c[551]!==j||c[10]!==R||c[11]!==z?(r=e=>(0,a.jsx)(iD,'
           '{item:z,index:R,children:withCloudChatTime(e,z,j)}),c[551]=j,c[10]=R')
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
        start = 'let R=(0,c.memo)(function(e){let t,n,u,i,s,d,h,g,f,x=(0,l.c)(34)'
        helper = (source / 'chat-details.js').read_text(encoding='utf-8')
        text = swap(text, start, helper + '\n' + start)
        return swap(text, '"data-turn-key":y,children:h}', '"data-turn-key":y,children:withChatDetails(m,h,c,r)}')
    if name == CLOUD_TRANSCRIPT:
        return cloud_transcript(text, (source / 'chat-details-cloud.js').read_text(encoding='utf-8'))
    return text
