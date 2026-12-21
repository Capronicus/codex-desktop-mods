"""Desktop 26.1215.41732 section menus, pet and transcript adapters."""
import json

from renderer_updates import add_pet_controls, section_colour_action, swap

SECTIONS = '542412.5cddeb7b56.js'
SHELL = SECTIONS
PET_MENU = '847878.553360747a.js'
LOCAL_TRANSCRIPT = '276172.7ce7a90fbe.js'
CLOUD_TRANSCRIPT = '208659.5fea20527a.js'
CHUNKS = {SECTIONS, SHELL, PET_MENU, LOCAL_TRANSCRIPT, CLOUD_TRANSCRIPT}


def connect_links(text):
    ready = 'await eR.K(eO),null!=(e=eP.appServices.applicationMenu)'
    return swap(text, ready, 'await eR.K(eO),'
                'window.localChatDetails?.onOpenLink(async url=>{await eP.appServices.desktopWindow.openLink({url})}),'
                'null!=(e=eP.appServices.applicationMenu)')


def sections(text, helper):
    menu = '{id:"section-chat-actions-separator",type:"separator"}'
    text = swap(text, menu, section_colour_action('j') + menu)
    # Keep both the section header and the native drag target in the portal.
    start = 'function fN(e){let t,n,i,l,o,d,u=(0,r.c)(28)'
    text = swap(text, start, helper + '\n' + start)
    end = 'containerId:A,children:[l,o]}),u[24]=o,u[25]=A,u[26]=l,u[27]=d):d=u[27],d}function fL'
    nested = ('window.localChatDetails?.subsectionParents?.[S.id]'
              '?c.createElement(cscNestedGroup,{React:c,portal:cscSectionPortal,'
              'section:S.id,parents:window.localChatDetails.subsectionParents[S.id]},d):d')
    return swap(text, end, end.replace(',d}function fL', ',' + nested + '}'
                'function cscSectionPortal(child,host){return sX.createPortal(child,host)}function fL'))


def layout(text, helper, pet_assets):
    # dYlv.W now resolves a default avatar for custom artwork. Use the same
    # selected ID and artwork queries as the native overlay to retain custom pets.
    adapter = """
        function cscUseNativePet() {
          const open = R.y(cy.k);
          const selected = R.y(cm.G);
          const id = selected ?? cf.s(selected).id;
          const local = R._(n("l2C7").Z, id).data;
          const cloud = R._(cg.l, id).pet;
          const avatars = n("SqlE");
          const avatar = avatars.i(local && [local], cloud && [cloud]).find(pet => pet.id === id);
          return {overlayOpen:open, avatar, source:avatar && avatars.a(avatar),
            sprite:n("djII").b, assets:cscPetAssets,
            summon:()=>nE.r(v.appServices?.avatarOverlay?.toggle({open:true}))};
        }
    """
    # The Windows compiler interchanged the listener and request names.
    listener, request = ('cx', 'cI') if 'JrIJ:(function(e,t,n){' in text else ('cI', 'cx')
    start = 'function ' + listener + '(){let e,t,n,a,r,i,s=(0,p.c)(11)'
    injected = helper + '\nconst cscPetAssets=' + json.dumps(pet_assets) + ';\n' + adapter
    text = swap(text, start, injected + start)
    effect = f'(0,h.useEffect)({request},i),'
    tail = '}' + 'function ' + request + '(){nE.r(v.appServices?.avatarOverlay?.requestOpenState())}'
    return swap(text, effect + 'null' + tail, effect + 'cscLayoutElement(h)' + tail)


def cloud_transcript(text, helper):
    # Extend the native React cache by one slot so a change of conversation
    # refreshes the message graph subscription even if item and index match.
    start = 'function rw(e){var t,n,i,r,c,m;let p,h,f,_,v,y,I=(0,s.c)(497),{dilEditDisclosure:'
    for old, new, count in [('g(Y,', 'o.i(e_.u,', 1), ('get(Nr,', 'get(ev.a,', 1),
                            ('EP.useMemo', 'd.useMemo', 1),
                            ('=Z(chatDetailsCloudTimeSelector', '=o._(chatDetailsCloudTimeSelector', 1),
                            ('$.', 'a.', 5)]:
        helper = swap(helper, old, new, count)
    text = swap(text, start, helper + '\n' + start.replace('(497)', '(498)'))
    old = 'I[24]!==H||I[25]!==ee?(v=e=>(0,a.jsx)(nE,{item:ee,index:H,children:e}),I[24]=H'
    new = ('I[497]!==G||I[24]!==H||I[25]!==ee?(v=e=>(0,a.jsx)(nE,'
           '{item:ee,index:H,children:withCloudChatTime(e,ee,G)}),I[497]=G,I[24]=H')
    return swap(text, old, new)


def patch(name, text, source, pet_assets):
    if name == SECTIONS:
        return sections(text, (source / 'sidebar-nesting.js').read_text(encoding='utf-8'))
    if name == PET_MENU:
        # This build calls the message factory as v.z rather than (0,v.z).
        # Present the same import to the shared menu adapter.
        text = swap(text, '{id:"pet-settings",icon:q.qy,message:v.z(',
                    '{id:"pet-settings",icon:q.qy,message:(0,v.z)(')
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
