"""Desktop 26.1120.50957 section menus, pet and transcript adapters."""
import json

from renderer_updates import add_pet_controls, section_colour_action, swap

SECTIONS = '881612.1334f4e5b6.js'
SHELL = '191628.7c4ce6e8ec.js'
PET_MENU = '355340.2e31e7f34f.js'
LOCAL_TRANSCRIPT = '394554.292165496c.js'
CLOUD_TRANSCRIPT = '959530.b3fcf09e54.js'
CHUNKS = {SECTIONS, SHELL, PET_MENU, LOCAL_TRANSCRIPT, CLOUD_TRANSCRIPT}


def sections(text, helper):
    menu = '{id:"section-chat-actions-separator",type:"separator"}'
    text = swap(text, menu, section_colour_action('A') + menu)
    # Use the section component's existing React and ReactDOM imports. Its
    # drop container and memoized child remain in the native component tree.
    start = 'function dp(e){let t,n,a,l,o,s,u=(0,i.c)(27)'
    text = swap(text, start, helper + '\n' + start)
    end = 'containerId:E,children:o}),u[24]=o,u[25]=E,u[26]=s):s=u[26],s}function dh'
    nested = ('window.localChatDetails?.subsectionParents?.[x.id]'
              '?d.createElement(cscNestedGroup,{React:d,portal:cscSectionPortal,'
              'section:x.id,parents:window.localChatDetails.subsectionParents[x.id]},s):s')
    # dp has its own "f" (sectionReorderDnd), so access ReactDOM in the outer scope.
    return swap(text, end, end.replace(',s}function dh', ',' + nested + '}'
                'function cscSectionPortal(child,host){return f.createPortal(child,host)}function dh'))


def layout(text, helper, pet_assets):
    # The desktop shell already imports the selection, open-state, data hooks
    # and dispatcher. Look up the sprite and local pet selector lazily.
    adapter = """
        function cscUseNativePet() {
          const open = C.Ul(lY.k);
          const selection = lK.WU();
          const id = selection.selectedAvatarId ?? selection.selectedAvatar.id;
          const local = C._U(n("l2C7").Zn, id).data;
          const cloud = C._U(lX.lc, id).pet;
          const avatars = n("SqlE");
          const avatar = avatars.i0(local && [local], cloud && [cloud]).find(pet => pet.id === id);
          return {overlayOpen:open, avatar, source:avatar && avatars.aN(avatar),
            sprite:n("FPUb").bH, assets:cscPetAssets,
            summon:()=>t9.O1.dispatchMessage("avatar-overlay-open",{})};
        }
    """
    start = 'function lJ(){let e,t,n,a,r,s,i=(0,d.c)(11)'
    injected = helper + '\nconst cscPetAssets=' + json.dumps(pet_assets) + ';\n' + adapter
    text = swap(text, start, injected + start)
    return swap(text, '(0,h.useEffect)(lZ,s),null}function lZ(){t9.O1.dispatchMessage("avatar-overlay-open-state-request"',
                '(0,h.useEffect)(lZ,s),cscLayoutElement(h)}function lZ(){t9.O1.dispatchMessage("avatar-overlay-open-state-request"')


def cloud_transcript(text, helper):
    # The native compiler memoizes the wrapper by item and index. It also
    # needs conversationId when that wrapper subscribes to a message graph.
    start = 'function oA(e){let t,n,i,r=(0,s.c)(528),{dilPreparationId:'
    for old, new, count in [('g(Y,', '(0,o.i1)(X.u,', 1), ('get(Nr,', 'get(ec.Jv,', 1),
                            ('EP.useMemo', 'd.useMemo', 1),
                            ('=Z(chatDetailsCloudTimeSelector', '=o._U(chatDetailsCloudTimeSelector', 1),
                            ('$.', 'a.', 5)]:
        helper = swap(helper, old, new, count)
    text = swap(text, start, helper + '\n' + start.replace('(528)', '(529)'))
    old = 'r[6]!==k||r[7]!==F?(i=e=>(0,a.jsx)(iw,{item:F,index:k,children:e}),r[6]=k'
    new = ('r[528]!==b||r[6]!==k||r[7]!==F?(i=e=>(0,a.jsx)(iw,'
           '{item:F,index:k,children:withCloudChatTime(e,F,b)}),r[528]=b,r[6]=k')
    return swap(text, old, new)


def patch(name, text, source, pet_assets):
    if name == SECTIONS:
        return sections(text, (source / 'sidebar-nesting.js').read_text(encoding='utf-8'))
    if name == SHELL:
        return layout(text, (source / 'chat-layout.js').read_text(encoding='utf-8'), pet_assets)
    if name == PET_MENU:
        updated = add_pet_controls(text.encode()).decode()
        if updated == text:
            raise ValueError('Unrecognised floating pet menu')
        return updated
    if name == LOCAL_TRANSCRIPT:
        start = 'let w=(0,c.memo)(function(e){let t,n,u,i,a,h,g,d,x,f=(0,l.c)(34)'
        helper = (source / 'chat-details.js').read_text(encoding='utf-8')
        text = swap(text, start, helper + '\n' + start)
        return swap(text, '"data-turn-key":y,children:g}', '"data-turn-key":y,children:withChatDetails(m,g,c,r)}')
    if name == CLOUD_TRANSCRIPT:
        return cloud_transcript(text, (source / 'chat-details-cloud.js').read_text(encoding='utf-8'))
    return text
