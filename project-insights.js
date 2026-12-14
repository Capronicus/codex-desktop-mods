// A visit starts on entry into a project and ends when its last visible chat closes.
// Keep its starting point stable while the user reads or refreshes the catch-up.
function installProjectInsights() {
  const api=window.localChatDetails;
  if(!api?.projectInsights || !api.savedViewData || window.cscProjectReview)return;
  const catchupOn=api.featureStates?.project_catchup!=='unsupported';
  const sharedOn=api.featureStates?.shared_file_indicator!=='unsupported';
  if(!catchupOn && !sharedOn)return;
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const projectID=id=>typeof id==='string' && /^[\w.@:-]{1,256}$/.test(id);
  const clock=date=>new Date(date).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const runtime=()=>window.cscGroupActivity?.snapshot?.() || {running:[],waiting:[],groups:[]};
  const node=(tag,text)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;return el;};
  function button(text,onClick){const el=node('button',text);el.type='button';el.onclick=onClick;return el;}
  let catalog,loadedAt=0,catalogRequest,dialog,sessionId=0,trackTimer,activityTimer,expandedProject=null;
  const visits=new Map();
  function writeVisit(id,at){
    if(!catalog?.account)return;
    const key='codex.mods.project-visit.v1/'+catalog.account+'/'+id;
    try{if((Number(localStorage.getItem(key))||0)<at)localStorage.setItem(key,String(at));}catch{/* Local persistence may be disabled. */}
  }
  function visit(id){
    if(visits.has(id))return visits.get(id);
    let previous=0;
    try{previous=Number(localStorage.getItem('codex.mods.project-visit.v1/'+catalog.account+'/'+id));}catch{/* First visit in this window. */}
    const now=Date.now(), prior=Number.isSafeInteger(previous) && previous>0 && previous<=now;
    const state={since:prior?previous:now,first:!prior};visits.set(id,state);writeVisit(id,now);return state;
  }
  async function catalogue(force=false,compact=false){
    if(catalogRequest)await catalogRequest;
    if(!force && catalog && (compact || !catalog.compact) && Date.now()-loadedAt<30000)return catalog;
    if(!catalogRequest)catalogRequest=api.savedViewData({compact,force,previous:catalog?.version}).then(data=>{
      if(!data && catalog){loadedAt=Date.now();return catalog;}
      if(catalog && data.account!==catalog.account){visits.clear();if(dialog?.open)dialog.close();}
      const chats=new Map(data.chats.map(row=>[row.id,row]));
      const names=new Map(Object.entries(data.projects||{}));
      for(const row of data.chats)if(projectID(row.project) && !names.has(row.project))names.set(row.project,row.project);
      catalog={account:data.account,chats,names,compact,version:data.version};loadedAt=Date.now();return catalog;
    }).finally(()=>{catalogRequest=null;});
    return catalogRequest;
  }
  function chatProject(thread){
    const fromCatalog=catalog?.chats.get(thread)?.project;
    if(projectID(fromCatalog))return fromCatalog;
    // The local catalogue can lag a just-created chat. The native project row
    // already has its owner even before a group membership update arrives.
    if(uuid.test(thread)){
      const row=document.querySelector('[data-csc-chat-key="local:'+thread+'"][data-csc-owner]');
      if(projectID(row?.dataset.cscOwner))return row.dataset.cscOwner;
    }
    return runtime().groups?.find(g=>g.key.startsWith('project:') && g.members?.includes(thread))?.key.slice(8);
  }
  const screenThreads=()=>[...document.querySelectorAll('[data-csc-active-thread]')].filter(el=>el.getClientRects().length)
    .map(el=>el.dataset.cscActiveThread).filter(id=>uuid.test(id));
  function reconcile(){
    if(!catchupOn||!catalog||document.hidden||!document.hasFocus())return;
    const ids=new Set(screenThreads().map(chatProject).filter(projectID));
    if(expandedProject)ids.add(expandedProject);
    if(dialog?.open && dialog.dataset.project)ids.add(dialog.dataset.project);
    for(const id of visits.keys())if(!ids.has(id)){writeVisit(id,Date.now());visits.delete(id);}
    for(const id of ids)visit(id);
    for(const bar of document.querySelectorAll('[data-csc-chat-tools]')){
      const id=chatProject(bar.dataset.cscChatTools),state=visits.get(id);
      let opener=bar.querySelector(':scope > [data-csc-project-return]');
      if(!state){opener?.remove();continue;}
      if(!opener){opener=button('Project catch-up',()=>open(chatProject(bar.dataset.cscChatTools)));opener.dataset.cscProjectReturn='';bar.append(opener);}
      const hint=state.first?'First project visit':'Since your last visit · '+clock(state.since);
      if(opener.title!==hint)opener.title=hint;
    }
  }
  async function track(){
    if(!catchupOn||document.hidden)return;
    try{await catalogue(false,!dialog?.open);reconcile();}catch{/* Explicit refresh shows catalogue errors. */}
  }
  function queueTrack(){clearTimeout(trackTimer);trackTimer=setTimeout(track,180);}
  function leave(){for(const id of visits.keys())writeVisit(id,Date.now());visits.clear();}
  function jump(row){
    dialog?.close();
    if(!row.turn)return api.openChat(row.thread);
    window.dispatchEvent(new CustomEvent('csc-resume',{detail:{thread:row.thread,turn:row.turn,role:row.role||'user',item:row.item||null,source:'project-insights'}}));
  }
  const style=node('style');style.textContent=`
    .csc-project-insights{width:min(720px,90vw);max-height:83vh;box-sizing:border-box;padding:18px;background:Canvas;color:CanvasText;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:12px;margin:auto;font:14px/1.45 system-ui;overflow:auto}
    .csc-project-insights::backdrop{background:#0006}.csc-project-insights header,.csc-project-insights nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.csc-project-insights header{justify-content:space-between;margin-bottom:10px}
    .csc-project-insights h2,.csc-project-insights h3,.csc-project-insights p{margin:0}.csc-project-insights h2{font-size:1.18rem}.csc-project-insights h3{font-size:1rem;margin:12px 0 3px}
    .csc-project-insights button,.csc-project-insights select{color:inherit;background:Canvas;font:inherit;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:6px;padding:4px 8px;max-width:100%}
    .csc-project-insights button{cursor:pointer}.csc-project-insights button[aria-pressed=true]{font-weight:650;border-color:currentColor}.csc-project-insights nav{margin-bottom:10px}
    .csc-project-insights ul{list-style:none;padding:0;margin:0}.csc-project-insights li{margin:4px 0;overflow-wrap:anywhere}.csc-project-insights li button{text-align:left;width:100%}.csc-project-insights small{display:block;color:var(--color-text-secondary,GrayText)}
    .csc-project-insights [role=status]{margin-top:6px;color:var(--color-text-secondary,GrayText)}
    [data-csc-file-indicator]{display:block;color:inherit;font:inherit;cursor:pointer;text-align:start;padding:3px 10px}.csc-project-insights code{overflow-wrap:anywhere}
  `;document.head.append(style);
  let overlaps={rows:[],skipped:0},overlapKey='',overlapTime=0,overlapRequest,overlapError=false;
  function activeRows(){const state=runtime();return [...new Set(state.running||[])].filter(id=>uuid.test(id)).sort().map(thread=>({thread,turn:state.runningTurns?.[thread]||null}));}
  function reflectBadges(){
    const sidebar=document.getElementById('csc-sidebar-tools');
    if(sidebar)badge(sidebar,overlaps.rows.length,'Shared files');
    for(const bar of document.querySelectorAll('[data-csc-chat-tools]')){
      const rows=overlaps.rows.filter(r=>r.chats.some(c=>c.thread===bar.dataset.cscChatTools));
      badge(bar,rows.length,'Shared files');
    }
  }
  function badge(host,count,title){
    let b=host.querySelector(':scope > [data-csc-file-indicator]');
    if(!count){b?.remove();return;}
    if(!b){b=button('',()=>open(null,null,'shared'));b.dataset.cscFileIndicator='';host.prepend(b);}
    const name=title+' · '+count;if(b.textContent!==name)b.textContent=name;
    const tip=overlaps.rows.filter(r=>!host.dataset.cscChatTools||r.chats.some(c=>c.thread===host.dataset.cscChatTools)).map(r=>r.file).join('\n');
    if(b.title!==tip)b.title=tip;
  }
  async function refreshOverlaps(force=false){
    if(!sharedOn||document.hidden)return;
    const active=activeRows(),key=JSON.stringify(active),same=key===overlapKey;
    if(!same){overlaps={rows:[],skipped:0};overlapError=false;overlapKey=key;overlapTime=0;reflectBadges();}
    if(active.length<2)return;
    if(overlapRequest){await overlapRequest;if(key===JSON.stringify(activeRows()) && key===overlapKey && overlapTime===0)return refreshOverlaps();return;}
    if(same && !force && Date.now()-overlapTime<10000)return;
    overlapRequest=(async()=>{
      try{const result=await api.projectInsights({op:'overlap',active});
        if(key===JSON.stringify(activeRows())){overlaps=result;overlapError=false;}
      }catch{if(key===JSON.stringify(activeRows())){overlaps={rows:[],skipped:0};overlapError=true;}}
      finally{if(key===JSON.stringify(activeRows()))overlapTime=Date.now();overlapRequest=null;reflectBadges();}
    })();await overlapRequest;
  }
  function section(body,title,rows,empty,draw){
    const group=node('section');group.append(node('h3',title));body.append(group);
    if(!rows.length){group.append(node('p',empty));return;}
    const list=node('ul');group.append(list);const append=row=>{const el=node('li');draw(el,row);list.append(el);};
    let at=0;const more=button('Show more',()=>page());
    function page(){rows.slice(at,at+35).forEach(append);at+=35;if(at<rows.length)group.append(more);else more.remove();}page();
  }
  function rowButton(li,row,label,detail){const b=button(label,()=>jump(row));if(detail)b.append(node('small',detail));li.append(b);}
  function sortByDate(rows){return rows.sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)||a.title.localeCompare(b.title));}
  let rerender;
  async function open(project,title,mode='catchup'){
    if(mode==='catchup'&&!catchupOn)mode='shared';
    if(mode==='shared'&&!sharedOn)return;
    const old=dialog;if(old?.open)old.close();
    const id=++sessionId,box=node('dialog'),header=node('header'),heading=node('h2'),nav=node('nav'),body=node('div'),status=node('p');
    dialog=box;box.className='csc-project-insights';box.setAttribute('aria-labelledby','csc-project-heading');heading.id='csc-project-heading';
    header.append(heading,button('Close',()=>box.close()));status.setAttribute('role','status');box.append(header,nav,status,body);document.body.append(box);
    let version=0,busy=false,pending=false,signature='';
    box.addEventListener('close',()=>{box.remove();if(dialog===box){dialog=null;rerender=null;queueTrack();}},{once:true});
    box.showModal();
    const live=v=>id===sessionId&&dialog===box&&box.open&&version===v;
    async function draw(force=false){
      if(busy){pending=true;return;}busy=true;
      const v=version;
      try{
        if(mode==='shared'){
          await refreshOverlaps(force);if(!live(v))return;
          const sig=JSON.stringify([mode,overlaps,overlapError]);if(sig===signature)return;signature=sig;
          body.replaceChildren();status.textContent=overlapError?'Could not check the active chats. Use Refresh to try again.':
            overlaps.skipped?'Some local histories could not be read.':'';
          section(body,'Files edited by active chats',overlaps.rows,overlapError?'File activity is currently unavailable.':'No active chats have edited the same file in the same Git worktree.',(li,row)=>{
            li.append(node('strong',row.file),node('small',row.worktree));
            for(const chat of row.chats)rowButton(li,chat,chat.title,chat.action+' · '+clock(chat.date));
          });return;
        }
        const data=await catalogue(force);if(!live(v))return;
        if(!select.options.length){
          if(projectID(project) && !data.names.has(project))select.add(new Option(title||project,project));
          for(const [key,name] of [...data.names].sort((a,b)=>a[1].localeCompare(b[1])))select.add(new Option(key===project&&title?title:name,key));
          const initial=project || screenThreads().map(chatProject).find(projectID) || select.options[0]?.value;
          if(initial)select.value=initial;
        }
        project=select.value;if(!project){status.textContent='Open or create a local project to record your first visit.';body.replaceChildren();return;}
        box.dataset.project=project;reconcile();const current=visit(project),until=Date.now();
        const summary={finished:[],files:[],questions:[],latest:[],skipped:0};let cursor=null;
        do{
          const page=await api.projectInsights({op:'catchup',project,since:current.since,until,cursor});if(!live(v))return;
          for(const k of ['finished','files','questions','latest'])summary[k].push(...page[k]);
          summary.skipped+=Number(page.skipped)||0;cursor=page.cursor;
        }while(cursor);
        const state=runtime(),busyThreads=new Set(state.running||[]),latest=new Map(summary.latest.map(row=>[row.thread,row]));
        const questions=new Map(summary.questions.filter(row=>latest.get(row.thread)?.turn===row.turn).map(row=>[row.thread,row]));
        // The transcript still contains an unanswered question while its
        // live request is snoozed. A subsequent live request is added below.
        for(const wait of state.snoozed||[]){
          busyThreads.add(wait.thread);
          const recorded=questions.get(wait.thread);
          if(recorded && (!wait.turn || wait.turn===recorded.turn))questions.delete(wait.thread);
        }
        const liveRequests=new Map();
        for(const wait of state.waiting||[]){
          if(!uuid.test(wait.thread) || !(wait.groupKeys?.includes('project:'+project) || chatProject(wait.thread)===project))continue;
          busyThreads.add(wait.thread);
          const recorded=questions.get(wait.thread),fallback=(!wait.turn || wait.turn===recorded?.turn)?recorded:null,last=latest.get(wait.thread);
          const key=wait.requestKey||wait.thread;
          liveRequests.set(key,{thread:wait.thread,title:wait.title||data.chats.get(wait.thread)?.title||fallback?.title||'Untitled chat',
            turn:wait.turn||fallback?.turn||(!last?.closed && last?.turn)||null,item:wait.item||fallback?.item||null,role:'assistant',
            text:wait.prompt||fallback?.text||wait.label||(wait.kind==='approval'?'Approval requested':'Waiting for input'),
            date:fallback?.date||new Date(wait.since).toISOString()});
        }
        for(const row of liveRequests.values())questions.delete(row.thread);
        for(const [key,row] of liveRequests)questions.set(key,row);
        // Some native requests omit the turn ID. Use an explicitly ongoing local
        // turn even when its last event predates the project visit.
        const unanchored=[...questions].filter(([key,q])=>!q.turn || (!liveRequests.has(key) && Date.parse(q.date)<=current.since));
        for(let i=0;i<unanchored.length;i+=32){
          const page=unanchored.slice(i,i+32);
          const anchors=await api.projectInsights({op:'questionTurns',threads:[...new Set(page.map(([,q])=>q.thread))]});
          if(!live(v))return;
          const byThread=new Map(anchors.map(a=>[a.thread,a]));
          for(const [key,row] of page){
            const anchor=byThread.get(row.thread);
            if(!liveRequests.has(key) && (!anchor?.question || anchor.turn!==row.turn)){questions.delete(key);continue;}
            if(anchor)questions.set(key,{...row,turn:anchor.turn,item:row.item||anchor.item,text:row.text==='Waiting for input'?anchor.text||row.text:row.text});
          }
        }
        const finished=sortByDate(summary.finished.filter(row=>latest.get(row.thread)?.turn===row.turn && !busyThreads.has(row.thread) && !questions.has(row.thread)));
        // The evidence reader can split a long chat across pages.
        const byFile=new Map();
        for(const row of summary.files){
          const key=JSON.stringify([row.thread,row.worktree,row.file]),old=byFile.get(key);
          if(!old || Date.parse(row.date)>=Date.parse(old.date))byFile.set(key,row);
        }
        const changes=sortByDate([...byFile.values()]),openQuestions=sortByDate([...questions.values()]);
        const sig=JSON.stringify([project,current,finished,changes,openQuestions,summary.skipped]);if(sig===signature)return;signature=sig;
        status.textContent=(current.first?'First visit recorded. Showing activity from '+clock(current.since)+'.':'Since your last visit · '+clock(current.since))+
          (summary.skipped?' Some local histories could not be read.':'');body.replaceChildren();
        section(body,'Finished chats',finished,'No chats finished since your last visit.',(li,r)=>rowButton(li,r,r.title,[clock(r.date),r.summary].filter(Boolean).join(' · ')));
        section(body,'Files changed',changes,'No completed file edits since your last visit.',(li,r)=>rowButton(li,r,r.file,[r.title,r.action,clock(r.date)].join(' · ')));
        section(body,'Open questions',openQuestions,'No open questions were found.',(li,r)=>rowButton(li,r,r.text,[r.title,r.turn?'':'Open chat'].filter(Boolean).join(' · ')));
      }catch{if(live(v)){signature='';status.textContent='Could not load this view. Use Refresh to try again.';}}
      finally{busy=false;if(pending&&dialog===box){pending=false;draw();}}
    }
    const select=node('select');select.setAttribute('aria-label','Project');select.onchange=()=>{project=select.value;switchView('catchup');};
    function switchView(next){
      ++version;mode=next;signature='';heading.textContent=mode==='catchup'?'Project catch-up':'Shared files';
      status.textContent='Checking local activity…';body.replaceChildren();nav.replaceChildren();delete box.dataset.project;
      if(mode==='catchup')nav.append(select);
      if(mode==='catchup'&&sharedOn)nav.append(button('Shared files',()=>switchView('shared')));
      if(mode==='shared'&&catchupOn)nav.append(button('Project catch-up',()=>switchView('catchup')));
      nav.append(button('Refresh',()=>draw(true)));draw();
    }
    rerender=()=>draw();switchView(mode);
  }
  // Reading the inbox must not start a visit or advance another project's clock.
  window.cscProjectReview={open,openShared:()=>open(null,null,'shared'),
    visitStart:(account,project)=>catalog?.account===account?visits.get(project)?.since:undefined};
  window.addEventListener('csc-project-catchup',e=>open(e.detail?.project,e.detail?.title));
  window.addEventListener('csc-group-activity',()=>{
    queueTrack();
    clearTimeout(activityTimer);activityTimer=setTimeout(async()=>{await refreshOverlaps();rerender?.();},160);
  });
  function activeRefresh(){if(document.hidden)return;track();refreshOverlaps().then(()=>rerender?.());}
  // Expanding a project is a visit even before its first chat is selected.
  document.addEventListener('click',event=>{
    const row=event.target?.closest?.('[data-app-action-sidebar-project-id]');
    if(row){
      const id=row.dataset.appActionSidebarProjectId,was=row.dataset.appActionSidebarProjectCollapsed;
      requestAnimationFrame(()=>{
        const now=row.dataset.appActionSidebarProjectCollapsed;
        if(was==='true' && now==='false' && projectID(id))expandedProject=id;
        if(was==='false' && now==='true' && expandedProject===id)expandedProject=null;
        queueTrack();
      });
    }else if(event.target?.closest?.('[data-csc-chat-key]')){expandedProject=null;queueTrack();}
  },true);
  window.addEventListener('focus',activeRefresh);
  window.addEventListener('pagehide',leave);
  window.addEventListener('blur',leave);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)leave();else activeRefresh();});
  new MutationObserver(records=>{
    const target='[data-csc-active-thread],[data-csc-chat-tools],#csc-sidebar-tools';
    if(records.some(r=>r.type==='attributes'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches(target)||n.querySelector(target))))){queueTrack();if(sharedOn)reflectBadges();}
  }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-csc-active-thread','data-csc-chat-tools']});
  window.setInterval(()=>{if(document.hidden)return;track();for(const id of visits.keys())writeVisit(id,Date.now());
    if(dialog?.open || (sharedOn && activeRows().length>=2))refreshOverlaps().then(()=>rerender?.());},15000);
  activeRefresh();
}
