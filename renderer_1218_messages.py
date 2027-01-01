"""Linux and Store desktop 26.1218.102019 section menus, pet and transcript adapters."""
import json

from renderer_updates import add_pet_controls, section_colour_action, swap

SECTIONS = '116919.ac21b963d0.js'
SHELL = SECTIONS
PET_MENU = '736971.4f5cc83828.js'
LOCAL_TRANSCRIPT = '742669.126e3b5261.js'
CLOUD_TRANSCRIPT = '724786.75ffbad1b8.js'
CHUNKS = {SECTIONS, SHELL, PET_MENU, LOCAL_TRANSCRIPT, CLOUD_TRANSCRIPT}


def connect_links(text):
    ready = 'await eR.K(eP),null!=(e=eN.appServices.applicationMenu)'
    return swap(text, ready, 'await eR.K(eP),'
                'window.localChatDetails?.onOpenLink(async url=>{await eN.appServices.desktopWindow.openLink({url})}),'
                'null!=(e=eN.appServices.applicationMenu)')


def sections(text, helper):
    menu = '{id:"section-chat-actions-separator",type:"separator"}'
    text = swap(text, menu, section_colour_action('i') + menu)
    # Keep both the section header and the native drag target in the portal.
    start = 'function mn(e){let t,n,a,s,o,c,u=(0,i.c)(29)'
    text = swap(text, start, helper + '\n' + start)
    end = 'containerId:A,children:[s,o]}),u[25]=o,u[26]=A,u[27]=s,u[28]=c):c=u[28],c}function ma'
    nested = ('window.localChatDetails?.subsectionParents?.[w.id]'
              '?d.createElement(cscNestedGroup,{React:d,portal:cscSectionPortal,'
              'section:w.id,parents:window.localChatDetails.subsectionParents[w.id]},c):c')
    return swap(text, end, end.replace(',c}function ma', ',' + nested + '}'
                'function cscSectionPortal(child,host){return lB.createPortal(child,host)}function ma'))


def layout(text, helper, pet_assets):
    # Edpb.W now resolves a default avatar for custom artwork. Use the same
    # selected ID and artwork queries as the native overlay to retain custom pets.
    adapter = """
        function cscUseNativePet() {
          const open = O.y(cP.k);
          const selected = O.y(cC.G);
          const id = selected ?? cE.s(selected).id;
          const local = O._(n("YsOX").Z, id).data;
          const cloud = O._(cj.l, id).pet;
          const avatars = n("rKLS");
          const avatar = avatars.i(local && [local], cloud && [cloud]).find(pet => pet.id === id);
          return {overlayOpen:open, avatar, source:avatar && avatars.a(avatar),
            sprite:n("djII").b, assets:cscPetAssets,
            summon:()=>nL.r(v.appServices?.avatarOverlay?.toggle({open:true}))};
        }
    """
    start = 'function ck(){let e,t,n,a,r,i,s=(0,h.c)(11)'
    injected = helper + '\nconst cscPetAssets=' + json.dumps(pet_assets) + ';\n' + adapter
    text = swap(text, start, injected + start)
    return swap(text, '(0,p.useEffect)(cT,i),null}function cT(){nL.r(v.appServices?.avatarOverlay?.requestOpenState())}',
                '(0,p.useEffect)(cT,i),cscLayoutElement(p)}function cT(){nL.r(v.appServices?.avatarOverlay?.requestOpenState())}')


def cloud_transcript(text, helper):
    # Extend the native React cache by one slot so a change of conversation
    # refreshes the message graph subscription even if item and index match.
    start = 'function rf(e){var t,n,i,o,d,g,m;let p,h,f,_,v,y,I,x,b,w,C=(0,s.c)(548),A=l.g(tb.G),{dilEditDisclosure:'
    for old, new, count in [('g(Y,', 'l.i(ei.u,', 1), ('get(Nr,', 'get(er.a,', 1),
                            ('EP.useMemo', 'c.useMemo', 1),
                            ('=Z(chatDetailsCloudTimeSelector', '=l._(chatDetailsCloudTimeSelector', 1),
                            ('$.', 'a.', 5)]:
        helper = swap(helper, old, new, count)
    text = swap(text, start, helper + '\n' + start.replace('(548)', '(549)'))
    old = 'C[32]!==z||C[33]!==ea?(y=e=>(0,a.jsx)(na,{item:ea,index:z,children:e}),C[32]=z'
    new = ('C[548]!==D||C[32]!==z||C[33]!==ea?(y=e=>(0,a.jsx)(na,'
           '{item:ea,index:z,children:withCloudChatTime(e,ea,D)}),C[548]=D,C[32]=z')
    return swap(text, old, new)


def patch(name, text, source, pet_assets):
    if name == SECTIONS:
        return sections(text, (source / 'sidebar-nesting.js').read_text(encoding='utf-8'))
    if name == PET_MENU:
        # This build calls the message factory as y.z.
        # Present the same import to the shared menu adapter.
        text = swap(text, '{id:"pet-settings",icon:j.qy,message:y.z(',
                    '{id:"pet-settings",icon:j.qy,message:(0,y.z)(')
        updated = add_pet_controls(text.encode()).decode()
        if updated == text:
            raise ValueError('Unrecognised floating pet menu')
        return updated
    if name == LOCAL_TRANSCRIPT:
        start = 'let D=(0,c.memo)(function(e){let t,n,u,o,i=(0,l.c)(16)'
        helper = (source / 'chat-details.js').read_text(encoding='utf-8')
        text = swap(text, start, helper + '\n' + start)
        return swap(text, '"data-turn-key":s,children:u}', '"data-turn-key":s,children:withChatDetails(a,u,c,r)}')
    if name == CLOUD_TRANSCRIPT:
        return cloud_transcript(text, (source / 'chat-details-cloud.js').read_text(encoding='utf-8'))
    return text
