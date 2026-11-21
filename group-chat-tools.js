// Renderer controls over the native sidebar activity snapshot.
function installGroupChatTools(api, sidebar, menu) {
  const states = api.featureStates || {};
  const needs = states.next_chat_needing_me === 'ready';
  const sorts = states.group_sort_modes === 'ready';
  const snoozing = needs && states.request_snooze === 'ready';
  if (!needs && !sorts) return;
  const runtime = () => window.cscGroupActivity;
  const snapshot = () => runtime()?.snapshot() || {groups:[], waiting:[]};
  const make = (tag, text) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    return element;
  };
  function button(text, parent, click) {
    const el = make('button', text);
    el.type = 'button';
    el.onclick = click;
    parent.append(el);
    return el;
  }
  const modes = new Map([['inherit','Use sidebar default'],['activity','Running first, then recent activity'],
    ['attention','Waiting for you first'],['manual','Desktop order']]);
  const style = make('style');
  style.textContent = `
    .csc-group-counts{display:flex;gap:.45em;align-items:center;font:11px/1.3 system-ui;padding:0 .6em 2px 1.2em;color:var(--color-text-secondary,GrayText)}
    .csc-group-counts button{font:inherit;color:var(--color-text-primary,CanvasText);text-decoration:underline;text-underline-offset:.15em;cursor:pointer}
    #csc-next-feedback{font-size:12px;padding:0 10px}#csc-next-feedback:empty{display:none}
    :is(#csc-sort-group,#csc-request-snoozes){width:min(24rem,90vw);padding:18px;border:1px solid GrayText;border-radius:12px;margin:auto;background:Canvas;color:CanvasText;font:14px/1.4 system-ui}
    :is(#csc-sort-group,#csc-request-snoozes)::backdrop{background:#0005}:is(#csc-sort-group,#csc-request-snoozes) h2{font-size:1.1em;margin:0 0 12px}
    :is(#csc-sort-group,#csc-request-snoozes) label{display:grid;gap:4px;margin:10px 0}:is(#csc-sort-group,#csc-request-snoozes) :is(select,button){font:inherit;background:Canvas;color:CanvasText;border:1px solid GrayText;border-radius:5px;padding:5px}
    :is(#csc-sort-group,#csc-request-snoozes) button{cursor:pointer}:is(#csc-sort-group,#csc-request-snoozes) :focus-visible,.csc-group-counts :focus-visible{outline:2px solid Highlight;outline-offset:2px}
    #csc-request-snoozes{max-height:78vh;overflow:auto}#csc-request-snoozes article{padding:8px 0;border-top:1px solid GrayText}
    #csc-request-snoozes article p{margin:3px 0;overflow-wrap:anywhere}#csc-request-snoozes [role=status]{margin:6px 0}`;
  document.head.append(style);
  const feedback = make('div');
  feedback.id = 'csc-next-feedback';
  feedback.setAttribute('role','status');
  let timeout, dialog;
  function tell(message) {
    clearTimeout(timeout);
    feedback.textContent = message;
    timeout = setTimeout(()=>{ feedback.textContent = ''; }, 5000);
  }
  const oldest = group => snapshot().waiting.find(row=>!group || row.groupKeys?.includes(group));
  async function visit(group) {
    const row = oldest(group);
    if (!row) {
      tell(group ? 'No chats are waiting for you in this group.' : 'No chats are waiting for you.');
      return;
    }
    try {
      if (!row.thread) return;
      await api.openChat(row.thread);
      // Opening a request leaves it in the queue until the desktop resolves it.
    } catch { tell('Could not open this chat. Try again.'); }
  }
  const launcher = needs ? button('Next chat needing me',sidebar,()=>visit()) : null;
  if (launcher) {
    launcher.id = 'csc-next-chat';
    launcher.setAttribute('aria-keyshortcuts','Control+Alt+J');
    sidebar.append(feedback);
    window.addEventListener('keydown', event => {
      if (event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey && !event.repeat &&
          !event.isComposing && !event.getModifierState?.('AltGraph') && event.code === 'KeyJ') {
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        visit();
      }
    },true);
  }

  const projectSelector = '[data-app-action-sidebar-project-id]';
  const sectionSelector = '[data-sidebar-project-container-id^="custom:"]';
  const headingSelector = '[data-app-action-sidebar-section-heading]';
  const headerSelector = projectSelector + ',' + headingSelector;
  function findHeaders(scope) {
    const result = new Map();
    for (const element of scope.querySelectorAll(headerSelector)) {
      const project = element.matches(projectSelector);
      const id = project ? element.getAttribute('data-app-action-sidebar-project-id')
        : element.closest(sectionSelector)?.getAttribute('data-sidebar-project-container-id')?.slice(7);
      if (!id) continue;
      const key = (project ? 'project:' : 'section:') + id;
      const label = element.getAttribute(project ? 'data-app-action-sidebar-project-label' : 'data-app-action-sidebar-section-heading');
      // Keep controls outside native buttons and drag handles.
      const anchor = project ? element : (element.closest('[data-app-action-sidebar-section-toggle],button,[role=button]') || element);
      result.set(anchor, {key,label:label || id,anchor});
    }
    return result;
  }
  function openSort(initial, initialLabel) {
    if (!sorts || !runtime()) return;
    dialog?.close();
    const available = new Map(snapshot().groups.map(g=>[g.key,g.label || g.key]));
    for (const {key,label} of findHeaders(document).values()) available.set(key,label);
    if (initial && !available.has(initial)) available.set(initial,initialLabel || initial);
    const box = make('dialog'), title = make('h2','Sort chats in a group');
    dialog = box; box.id = 'csc-sort-group'; title.id = 'csc-sort-group-title';
    box.setAttribute('aria-labelledby',title.id); box.append(title);
    function select(label, values) {
      const holder = make('label', label), field = make('select');
      for (const [value,name] of values) field.add(new Option(name,value));
      holder.append(field); box.append(holder);
      return field;
    }
    const choices = [...available].sort((a,b)=>a[1].localeCompare(b[1]));
    const group = select('Project or section',choices.map(([id,name])=>[id,(id.startsWith('section:')?'Section · ':'Project · ')+name]));
    const mode = select('Chat order',modes);
    if (initial) group.value = initial;
    function reflect() { mode.value = runtime()?.getMode(group.value) || 'inherit'; }
    group.onchange = reflect;
    const result = make('p'); result.setAttribute('role','status'); box.append(result);
    mode.onchange = () => {
      if (runtime()?.setMode(group.value,mode.value)===false) {
        result.textContent = 'Could not save this group’s order.'; reflect();
      } else result.textContent = '';
    };
    const crossWindow = event => {
      if (event.key===null || event.key?.startsWith('codex.mods.group-sort.v1.')) reflect();
    };
    if (!choices.length) { mode.disabled = group.disabled = true; box.append(make('p','No projects or sections are available.')); }
    reflect();
    button('Done',box,()=>box.close());
    const previous = document.activeElement;
    box.addEventListener('close',()=>{
      window.removeEventListener('csc-activity-order-changed',reflect);
      window.removeEventListener('storage',crossWindow);
      box.remove();
      if (dialog===box) { dialog=null; if (previous?.isConnected) previous.focus(); }
    },{once:true});
    window.addEventListener('csc-activity-order-changed',reflect);
    window.addEventListener('storage',crossWindow);
    document.body.append(box);
    box.showModal();
    (initial ? mode : group).focus();
  }
  function openSnoozes() {
    if (!runtime()?.snooze) return;
    dialog?.close();
    const previous=document.activeElement,box=make('dialog'),title=make('h2','Waiting requests');
    dialog=box; box.id='csc-request-snoozes'; title.id='csc-request-snoozes-title';
    box.setAttribute('aria-labelledby',title.id); box.append(title);
    const label=make('label','Snooze duration'),duration=make('select');
    for(const [value,text] of [['15','15 minutes'],['60','1 hour'],['tomorrow','Until tomorrow at 9 AM']])duration.add(new Option(text,value));
    label.append(duration);box.append(label);
    const list=make('div'),notice=make('p');notice.setAttribute('role','status');
    box.append(list,notice);
    let lastKey=null;
    const undo=button('Undo snooze',box,()=>{
      if(lastKey&&runtime().wake(lastKey))notice.textContent='Request returned to the queue.';
      lastKey=null;undo.hidden=true;
    });
    undo.hidden=true;
    const done=button('Done',box,()=>box.close());
    function delay() {
      if(duration.value!=='tomorrow')return Number(duration.value)*60000;
      const now=new Date(),tomorrow=new Date(now);
      tomorrow.setDate(tomorrow.getDate()+1);tomorrow.setHours(9,0,0,0);
      return tomorrow-now;
    }
    function renderRequests() {
      const state=snapshot(),snoozed=state.snoozed||[],fragment=document.createDocumentFragment();
      const focusKey=list.contains(document.activeElement)?document.activeElement.dataset.requestKey:null;
      let restoreFocus;
      for(const [items,heading] of [[state.waiting,'Waiting'],[snoozed,'Snoozed']]){
        if(!items.length)continue;
        fragment.append(make('h3',heading));
        for(const row of items){
          const article=make('article'),name=row.title||row.project||'Chat';
          article.setAttribute('aria-label',name);article.append(make('strong',name));
          if(row.project&&row.project!==name)article.append(make('p',row.project));
          article.append(make('p',row.prompt||row.label));
          if(row.until)article.append(make('p','Returns '+new Date(row.until).toLocaleString()));
          const action=button(row.until?'Wake now':'Snooze',article,()=>{
            const ok=row.until?runtime().wake(row.requestKey):runtime().snooze(row.requestKey,delay());
            if(!ok){notice.textContent='This request changed. Check the current queue.';return;}
            if(row.until){lastKey=null;notice.textContent='Request returned to the queue.';}
            else{lastKey=row.requestKey;notice.textContent='Request snoozed.';}
          });
          action.disabled=!row.requestKey;
          if(action.disabled)action.title='Waiting for the request identifier.';
          else action.dataset.requestKey=row.requestKey;
          if(focusKey&&focusKey===row.requestKey)restoreFocus=action;
          fragment.append(article);
        }
      }
      if(!state.waiting.length&&!snoozed.length)fragment.append(make('p','No pending requests.'));
      list.replaceChildren(fragment);
      undo.hidden=!lastKey||!snoozed.some(row=>row.requestKey===lastKey);
      if(focusKey)(restoreFocus||done).focus();
    }
    box.addEventListener('close',()=>{
      window.removeEventListener('csc-group-activity',renderRequests);
      box.remove();
      if(dialog===box){dialog=null;if(previous?.isConnected)previous.focus();}
    },{once:true});
    window.addEventListener('csc-group-activity',renderRequests);
    document.body.append(box);renderRequests();box.showModal();duration.focus();
  }
  if(snoozing)button('Manage waiting requests…',menu,openSnoozes);
  if (sorts) {
    button('Sort chats in a group…',menu,()=>openSort());
    window.addEventListener('csc-group-sort',e=>openSort(e.detail?.key,e.detail?.label));
  }
  if (!launcher) return;
  let list, scheduled=false;
  const badges = new Map();
  const observer = new MutationObserver(records=>{
    if (records.some(r=>r.type==='attributes' || [...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1 &&
        (n.matches(headerSelector) || n.querySelector(headerSelector))))) schedule();
  });
  function render() {
    scheduled=false;
    const host = sidebar.closest('[data-app-action-sidebar-scroll]');
    if (host !== list) {
      observer.disconnect();
      list = host;
      if (list) observer.observe(list,{childList:true,subtree:true,attributes:true,
        attributeFilter:['data-app-action-sidebar-project-id','data-app-action-sidebar-section-heading']});
    }
    const state = snapshot(), waiting = state.waiting, first = waiting[0];
    const waitingChats = new Set(waiting.map(row=>row.thread)).size;
    const nextLabel = 'Next chat needing me' + (waitingChats ? ' ('+waitingChats+')' : '');
    if (launcher.textContent!==nextLabel) launcher.textContent=nextLabel;
    launcher.title = [first?.title, first?.prompt || first?.label, first ? null : 'No chats waiting', 'Ctrl+Alt+J'].filter(Boolean).join(' · ');
    if (!host) return;
    const groups = new Map(state.groups.map(g=>[g.key,g]));
    const headers = findHeaders(host);
    for (const [node,badge] of badges) {
      if (!headers.has(node) || node.nextElementSibling!==badge) { badge.remove(); badges.delete(node); }
    }
    for (const {key,anchor,label} of headers.values()) {
      const group = groups.get(key);
      if (!group?.waiting && !group?.running) { badges.get(anchor)?.remove(); badges.delete(anchor); continue; }
      let badge = badges.get(anchor);
      if (!badge) {
        badge = make('div'); badge.className='csc-group-counts';
        anchor.after(badge); badges.set(anchor,badge);
      }
      const signature = JSON.stringify([key,label,group.running,group.waiting]);
      if (badge.dataset.counts===signature) continue;
      badge.dataset.counts=signature; badge.replaceChildren();
      if (group.running) badge.append(make('span',group.running+' running'));
      if (group.waiting) {
        const jump = button(group.waiting+' waiting for you',badge,event=>{
          event.preventDefault(); event.stopPropagation(); visit(key);
        });
        jump.setAttribute('aria-label',group.waiting+' waiting for you in '+label);
      }
    }
  }
  function schedule() { if (!scheduled) { scheduled=true; requestAnimationFrame(render); } }
  window.addEventListener('csc-group-activity',schedule);
  window.addEventListener('csc-sidebar-tools-mounted',schedule);
  schedule();
}
