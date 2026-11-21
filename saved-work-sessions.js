// Capture inspected turns independently of reading-position sync. Each saved
// session keeps a snapshot until the user explicitly updates it.
function installSavedWorkSessions(){
  const api=window.localChatDetails;
  if(!api?.workSessions || !api.openChat || api.featureStates?.saved_work_sessions==='unsupported'||window.cscSavedWorkSessions)return;
  const uuid=value=>typeof value==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
  const paneSelector='[data-csc-active-thread]',markerSelector='[data-csc-reply-turn][data-csc-origin-thread]';
  const node=(tag,text)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;return el;};
  function button(label,run){const el=node('button',label);el.type='button';el.onclick=run;return el;}
  const visible=el=>el.getClientRects().length>0;
  const activeThreads=()=>[...document.querySelectorAll(paneSelector)].filter(visible).map(p=>p.dataset.cscActiveThread).filter(uuid);
  const sessionKey=()=> 'codex.mods.active-work-session.v1/'+account;
  let account=null,active=null,box=null,viewVersion=0,openVersion=0,captureTimer,switchingTo=null;
  const last=new Map(),pinned=new Map(),writes=new Set();
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('codex.mods.work-sessions.v1'):null;
  const call=(op,data={})=>api.workSessions({op,scope:account,...data});
  const errorText=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const style=node('style');style.textContent=`
    .csc-work-dialog{width:min(620px,90vw);max-height:80vh;box-sizing:border-box;overflow:auto;margin:auto;padding:18px;border:1px solid color-mix(in srgb,currentColor 34%,transparent);border-radius:12px;background:Canvas;color:CanvasText;font:14px/1.45 system-ui}
    .csc-work-dialog::backdrop{background:#0006}.csc-work-dialog h2,.csc-work-dialog h3,.csc-work-dialog p{margin:0}.csc-work-dialog h2{font-size:1.18rem}.csc-work-dialog h3{font-size:1rem}.csc-work-dialog nav,.csc-work-dialog header,.csc-work-dialog footer{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:.5em 0}.csc-work-dialog header{justify-content:space-between}
    .csc-work-dialog ul{padding:0;list-style:none;margin:6px 0}.csc-work-dialog li{padding:6px 0;border-bottom:1px solid color-mix(in srgb,currentColor 15%,transparent)}.csc-work-dialog label{display:block;margin:6px 0}.csc-work-dialog label input[type=checkbox]{appearance:auto;display:inline-block;width:1em;height:1em;vertical-align:middle;margin-inline-end:7px;cursor:pointer;accent-color:Highlight}.csc-work-dialog input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box}.csc-work-dialog button,.csc-work-dialog input:not([type=checkbox]){font:inherit;color:inherit;background:Canvas;border:1px solid color-mix(in srgb,currentColor 34%,transparent);border-radius:6px;padding:4px 8px}.csc-work-dialog button{cursor:pointer}.csc-work-dialog button:disabled{opacity:.55;cursor:default}.csc-work-dialog [role=alert]:empty{display:none}.csc-work-dialog [role=alert]{margin-top:6px}.csc-work-dialog small,.csc-work-strip small{display:block;color:var(--color-text-secondary,GrayText)}.csc-work-dialog .session-passage{white-space:pre-wrap;overflow-wrap:anywhere}
    .csc-work-strip{padding:4px 10px;color:inherit;font:inherit}.csc-work-strip summary{cursor:pointer;font-weight:600;overflow-wrap:anywhere}.csc-work-strip button{display:block;width:100%;font:inherit;text-align:start;padding:2px 5px;border-radius:4px;cursor:pointer}.csc-work-strip button:hover,.csc-work-strip button:focus-visible{background:color-mix(in srgb,currentColor 12%,transparent)}.csc-work-strip button:disabled{opacity:.65;cursor:default}.csc-work-strip button[aria-current=true]{font-weight:650}.csc-work-strip [role=status]:empty{display:none}
  `;document.head.append(style);
  const strip=node('details');strip.className='csc-work-strip';strip.open=true;strip.hidden=true;
  const stripName=node('summary'),stripList=node('div'),stripStatus=node('small');stripStatus.setAttribute('role','status');strip.append(stripName,stripList,stripStatus);
  function mount(){const host=document.querySelector('#csc-sidebar-tools');if(active && host && strip.parentNode!==host)host.append(strip);}
  function onAccount(next){
    if(next===account)return;
    if(account!==null){box?.close();active=null;last.clear();pinned.clear();strip.hidden=true;}
    account=next;
  }
  let scopeRequest;
  async function ensure(){
    if(account)return;
    if(!scopeRequest)scopeRequest=api.workSessions({op:'list'}).then(data=>onAccount(data.scope)).finally(()=>{scopeRequest=null;});
    await scopeRequest;
  }
  function observePosition(row){
    if(!row||!uuid(row.thread)||!uuid(row.turn))return;
    const current=last.get(row.thread);
    if(current && current.turn===row.turn && current.role===row.role && current.item===row.item)return;
    last.set(row.thread,row);
    const write=ensure().then(()=>call('inspect',{position:row})).catch(()=>{if(last.get(row.thread)===row)last.delete(row.thread);});
    writes.add(write);write.finally(()=>writes.delete(write));
  }
  function readRow(thread,row,y,target){
    const markers=[...row.querySelectorAll(markerSelector)].filter(m=>m.dataset.cscOriginThread===thread && uuid(m.dataset.cscReplyTurn));
    if(!markers.length)return null;
    const user=row.querySelector('[data-user-message-bubble]');
    const role=(target?target.closest('[data-user-message-bubble]'):user && user.getBoundingClientRect().bottom>=y)?'user':'assistant';
    const marker=markers.find(m=>m.dataset.cscReplyRole===role)||markers[0];
    return {thread,turn:marker.dataset.cscReplyTurn,role,item:target?.closest('[data-response-annotation-target]')?.dataset.responseAnnotationTarget||marker.dataset.cscReplyItem||null,at:Date.now()};
  }
  function capture(){
    if(document.hidden)return;
    for(const [thread,pin] of pinned)if(!pin.row.isConnected)pinned.delete(thread);
    for(const pane of document.querySelectorAll(paneSelector)){
      const thread=pane.dataset.cscActiveThread;if(!uuid(thread)||!visible(pane))continue;
      const scroller=pane.closest('[data-app-action-timeline-scroll]')||pane,rect=scroller.getBoundingClientRect(),top=Math.max(0,rect.top),bottom=Math.min(innerHeight,rect.bottom);
      if(top>=bottom)continue;
      const y=top+Math.min(100,(bottom-top)/3),pin=pinned.get(thread);
      if(pin?.scroller===scroller && Math.abs(pin.top-scroller.scrollTop)<2 && pin.row.isConnected)continue;
      pinned.delete(thread);
      const rows=[...pane.querySelectorAll('[data-turn-key]')].filter(r=>{const b=r.getBoundingClientRect();return b.height && b.bottom>top && b.top<bottom;});
      const row=rows.find(r=>r.getBoundingClientRect().bottom>=y)||rows.at(-1);
      if(row)observePosition(readRow(thread,row,y));
    }
    mount();
    const current=activeThreads()[0];
    if(switchingTo?.thread===current || switchingTo?.until<Date.now())switchingTo=null;
    if(active && !switchingTo && current!==active.selected && active.members.some(m=>m.thread===current && m.state==='available')){
      active.selected=current;paint();call('select',{id:active.id,thread:current}).catch(()=>{});
    }
  }
  function soon(){if(!captureTimer)captureTimer=setTimeout(()=>{captureTimer=null;capture();},130);}
  document.addEventListener('pointerdown',e=>{
    if(e.target.closest?.('.csc-work-dialog,.csc-work-strip'))return;
    const row=e.target.closest?.('[data-turn-key]'),pane=row?.closest(paneSelector),thread=pane?.dataset.cscActiveThread;
    if(!uuid(thread)){capture();return;}
    const scroller=pane.closest('[data-app-action-timeline-scroll]')||pane;
    const position=readRow(thread,row,e.clientY,e.target);
    if(position){pinned.set(thread,{scroller,top:scroller.scrollTop,row});observePosition(position);}
  },true);
  document.addEventListener('scrollend',e=>{if(e.target.matches?.('[data-app-action-timeline-scroll]'))capture();},true);
  window.addEventListener('pagehide',capture);
  new MutationObserver(records=>{
    if(records.some(r=>r.type==='attributes'||[...r.addedNodes].some(n=>n.nodeType===1 && (n.matches(paneSelector+','+markerSelector+',#csc-sidebar-tools')||n.querySelector(paneSelector+','+markerSelector+',#csc-sidebar-tools')))))soon();
  }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-csc-active-thread']});
  function paint(){
    strip.hidden=!active;if(!active){strip.remove();return;}mount();stripName.textContent=active.name;stripList.replaceChildren();
    for(const member of active.members){
      const tag=member.state==='missing'?'Unavailable on this desktop':member.state==='archived'?'Archived':!member.turn?'Chat only':'';
      const b=button(member.title,()=>go(member));if(tag)b.append(node('small',tag));b.disabled=member.state==='missing';
      b.setAttribute('aria-current',String(member.thread===active.selected));stripList.append(b);
    }
    stripList.append(button('Manage sessions…',open),button('Close session',()=>{setActive(null);++openVersion;}));
  }
  function setActive(session){active=session;stripStatus.textContent='';if(session)sessionStorage.setItem(sessionKey(),session.id);else sessionStorage.removeItem(sessionKey());paint();}
  function navigate(row){
    if(row.turn&&!row.positionMissing){window.dispatchEvent(new CustomEvent('csc-resume',{detail:{thread:row.thread,turn:row.turn,role:row.role,item:row.item,source:'saved-session'}}));return;}
    return api.openChat(row.thread);
  }
  async function go(member){
    const version=++openVersion,session=active;
    if(!session || member.state==='missing')return;
    try{
      const row=await call('open',{id:session.id,thread:member.thread});
      if(active!==session || openVersion!==version)return;
      Object.assign(member,row);
      if(row.state==='archived'){paint();archived(row);return;}
      if(row.state==='missing'){paint();stripStatus.textContent='This chat is unavailable on this desktop.';return;}
      switchingTo={thread:member.thread,until:Date.now()+18000};
      active.selected=member.thread;paint();await navigate(row);
      if(active===session && openVersion===version)stripStatus.textContent=row.positionMissing?'The saved turn is unavailable. Opened the chat.':'';
    }catch(e){if(active===session)stripStatus.textContent=errorText(e);}
  }
  function shell(title){
    box?.close();const dialog=node('dialog'),head=node('header'),heading=node('h2',title),body=node('div'),errors=node('p');
    heading.id='csc-work-title';dialog.setAttribute('aria-labelledby',heading.id);head.append(heading,button('Close',()=>dialog.close()));
    errors.setAttribute('role','alert');dialog.className='csc-work-dialog';dialog.append(head,errors,body);document.body.append(dialog);
    box=dialog;dialog.addEventListener('close',()=>{dialog.remove();if(box===dialog)box=null;},{once:true});dialog.showModal();
    const version=++viewVersion;return {body,dialog,fail:e=>{if(box===dialog)errors.textContent=errorText(e);},live:()=>box===dialog && dialog.open && viewVersion===version};
  }
  function archived(row){
    const {body,dialog}=shell('Archived chat');body.append(node('h3',row.title));
    if(row.passage)body.append(node('small','Saved turn · '+(row.role==='user'?'You':'Assistant')),node('p',row.passage));
    else body.append(node('p',row.turn?'The saved passage is unavailable in this archived history.':'This chat has no saved turn.'));
    body.lastChild.className='session-passage';body.append(button('Open archived chat',()=>{dialog.close();navigate(row);}));
  }
  async function restore(id){
    const version=++openVersion;await ensure();const session=await call('get',{id});if(version!==openVersion)return;
    box?.close();setActive(session);strip.open=true;
    const member=session.members.find(m=>m.thread===session.selected && m.state==='available')||session.members.find(m=>m.state==='available');
    if(member)await go(member);else stripStatus.textContent='This session contains archived or unavailable chats.';
  }
  async function open(){
    capture();const ui=shell('Saved work sessions');ui.body.append(node('p','Loading sessions…'));
    try{
      const data=await api.workSessions({op:'list'});if(!ui.live())return;onAccount(data.scope);ui.body.replaceChildren();
      ui.body.append(button('New session',()=>edit(null).catch(ui.fail)));
      if(!data.sessions.length){ui.body.append(node('p','Save a set of local chats to return to their reading positions.'));return;}
      const list=node('ul');ui.body.append(list);
      for(const s of data.sessions){
        const li=node('li'),nav=node('nav');li.append(node('strong',s.name),node('small',s.count+' '+(s.count===1?'chat':'chats')));
        nav.append(button('Open session',()=>restore(s.id).catch(ui.fail)),button('Edit',()=>edit(s.id).catch(ui.fail)));li.append(nav);list.append(li);
      }
    }catch(e){ui.fail(e);}
  }
  async function edit(id){
    const ui=shell(id?'Edit work session':'Save work session');ui.body.append(node('p','Loading local chats…'));
    try{
      capture();await Promise.all([...writes]);
      const [choices,saved]=await Promise.all([call('choices'),id?call('get',{id}):null]);if(!ui.live())return;
      const records=new Map(choices.rows.map(r=>[r.thread,r]));
      for(const m of saved?.members||[])if(!records.has(m.thread))records.set(m.thread,m);
      const visibleNow=activeThreads(),selected=new Set(saved?saved.members.map(m=>m.thread):visibleNow.filter(t=>records.has(t)));
      const sessionId=id||crypto.randomUUID();
      const name=node('input');name.maxLength=100;name.value=saved?.name||'';const nameLabel=node('label','Session name');nameLabel.append(name);
      const search=node('input');search.type='search';const searchLabel=node('label','Find chats');searchLabel.append(search);
      const count=node('p'),list=node('ul'),nav=node('footer');list.setAttribute('aria-label','Chats to save');
      const more=button('Show more chats',()=>{limit+=50;rows();});let limit=50;
      const save=button('Save session',async()=>{
        save.disabled=true;
        try{
          capture();await Promise.all([...writes]);
          const next=await call('save',{id:sessionId,revision:saved?.revision||0,name:name.value.trim(),threads:[...selected],
            selected:activeThreads().find(t=>selected.has(t))||(selected.has(saved?.selected)?saved.selected:[...selected][0])});
          if(!ui.live())return;
          if(active?.id===next.id)setActive(await call('get',{id:next.id}));
          channel?.postMessage({id:next.id});open();
        }catch(e){ui.fail(e);updateCount();}
      });
      const updateCount=()=>{count.textContent=selected.size+' '+(selected.size===1?'chat':'chats')+' selected';save.disabled=!name.value.trim()||!selected.size;};
      function rows(){
        list.replaceChildren();const term=search.value.trim().toLocaleLowerCase();
        const matches=[...records.values()].filter(r=>!term||[r.title,r.project,r.thread].filter(Boolean).join(' ').toLocaleLowerCase().includes(term));
        for(const r of matches.slice(0,limit)){
          const li=node('li'),label=node('label'),check=node('input');check.type='checkbox';check.checked=selected.has(r.thread);
          check.onchange=()=>{if(check.checked)selected.add(r.thread);else selected.delete(r.thread);updateCount();};
          label.append(check,r.title||'Untitled chat');const meta=[r.project,r.state==='archived'?'Archived':r.state==='missing'?'Unavailable on this desktop':(r.inspected||r.turn)?'Reading position saved':'No inspected turn yet'].filter(Boolean);
          li.append(label,node('small',meta.join(' · ')));list.append(li);
        }
        if(!matches.length)list.append(node('li',term?'No chats match this search.':'Open a local chat to start a work session.'));
        more.hidden=matches.length<=limit;updateCount();
      }
      search.oninput=()=>{limit=50;rows();};name.oninput=updateCount;nav.append(save,button('Back',open));
      if(id)nav.append(button('Remove session',async()=>{
        if(!window.confirm('Remove “'+saved.name+'” from saved work sessions?'))return;
        try{await call('remove',{id,revision:saved.revision});if(active?.id===id)setActive(null);channel?.postMessage({id});open();}catch(e){ui.fail(e);}
      }));
      ui.body.replaceChildren(nameLabel,node('p','Reopening starts with your last active chat. Select another chat in the session sidebar to return to its saved turn.'),searchLabel,count,list,more,nav);
      rows();name.focus();
    }catch(e){ui.fail(e);}
  }
  window.cscSavedWorkSessions={open};window.addEventListener('csc-work-sessions',open);
  async function refreshActive(){
    try{
      const data=await api.workSessions({op:'list'});onAccount(data.scope);
      const id=sessionStorage.getItem(sessionKey());if(!id)return;
      if(!data.sessions.some(s=>s.id===id)){setActive(null);return;}
      const record=await call('get',{id});if(sessionStorage.getItem(sessionKey())===id)setActive(record);
    }catch{/* The sessions dialog exposes a retryable read error. */}
  }
  window.addEventListener('focus',()=>{refreshActive();soon();});
  if(channel)channel.onmessage=e=>{if(active?.id===e.data?.id)refreshActive();};
  refreshActive().then(soon);
}
