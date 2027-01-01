// Reduce repeated rows only in the native Recents container. Keep React's
// original list, item order, drag handles and keyboard focus intact.
function installCleanerRecents(api,tools,menu){
  const setting='codex.mods.clean-recents.v1', marker='data-csc-repeat';
  const chat='[data-csc-chat-key]', recents='[data-sidebar-project-container-id="chats"]';
  const collapsed='[hidden],[aria-hidden="true"],[data-app-action-sidebar-section-collapsed="true"],'+
    '[data-app-action-sidebar-project-collapsed="true"]';
  const source='[data-app-action-sidebar-project-list-id],[data-csc-project-group],'+
    '[data-sidebar-project-container-id^="custom:"],[data-sidebar-project-container-id^="project:"],'+
    '[data-sidebar-project-container-id="pinned"],[data-app-action-sidebar-thread-pinned="true"],[data-csc-cloud-pinned="true"]';
  const label=document.createElement('label'),check=document.createElement('input'),count=document.createElement('small');
  label.className='csc-activity-order';
  check.type='checkbox';check.setAttribute('aria-label','Hide chats already shown above');
  label.append(check,'Hide chats already shown above',count);menu.append(label);
  const css=document.createElement('style');
  css.textContent=recents+' ['+marker+']{display:none!important}';
  document.head.append(css);
  let frame=0,root,hidden=new Set();
  function identity(row){
    const key=row.dataset.cscChatKey?.replace(/^codex:thread:/,'');
    if(!key || key.includes('client-new-thread:'))return null;
    const host=row.dataset.appActionSidebarThreadHostId||row.dataset.cscForkHost||'';
    return JSON.stringify([host,key]);
  }
  function apply(next){
    for(const node of hidden)if(!next.has(node))node.removeAttribute(marker);
    for(const node of next)if(!hidden.has(node))node.setAttribute(marker,'');
    hidden=next;
    const value=next.size?'('+next.size+')':'';
    if(count.textContent!==value)count.textContent=value;
  }
  function update(){
    frame=0;
    const area=tools.closest('[data-app-action-sidebar-scroll]');
    if(root!==area){
      observer.disconnect();root=area;
      if(root && check.checked)observer.observe(root,{childList:true,subtree:true,attributes:true,
        attributeFilter:['data-csc-chat-key','data-app-action-sidebar-thread-host-id','data-csc-fork-host','data-sidebar-project-container-id',
          'aria-hidden','hidden','data-app-action-sidebar-section-collapsed','data-app-action-sidebar-project-collapsed',
          'data-app-action-sidebar-thread-pinned','data-csc-cloud-pinned']});
    }
    const next=new Set(),above=new Set(),state=window.cscGroupActivity?.snapshot?.();
    if(!check.checked || !root || !state){apply(next);return;}
    const outstanding=new Set();
    for(const item of [...state.waiting||[],...state.snoozed||[]]){
      if(item.thread)outstanding.add(item.thread);
      if(item.key)outstanding.add(item.key.replace(/^codex:thread:/,''));
    }
    for(const row of root.querySelectorAll(chat)){
      const id=identity(row);
      if(!id)continue;
      if(!row.closest(recents)){
        if(row.closest(source) && !row.closest(collapsed)
          && row.getClientRects().length && row.clientHeight && getComputedStyle(row).visibility==='visible')above.add(id);
        continue;
      }
      const key=row.dataset.cscChatKey.replace(/^codex:thread:/,'');
      if(!above.has(id)||outstanding.has(key)||outstanding.has(key.split(':').at(-1)))continue;
      const item=row.closest('[role="listitem"]');
      const target=item && item.closest(recents) && item.querySelectorAll(chat).length===1?item:row;
      if(!target.contains(document.activeElement))next.add(target);
    }
    apply(next);
  }
  function queue(){if(check.checked && !frame)frame=requestAnimationFrame(update);}
  const observer=new MutationObserver(records=>{
    if(records.some(r=>!tools.contains(r.target)))queue();
  });
  function reflect(){
    check.checked=localStorage.getItem(setting)==='on';
    if(check.checked)queue();
    else{
      observer.disconnect();root=null;cancelAnimationFrame(frame);frame=0;apply(new Set());
    }
  }
  check.onchange=()=>{localStorage.setItem(setting,check.checked?'on':'off');reflect();};
  window.addEventListener('storage',e=>{if(!e.key||e.key===setting)reflect();});
  for(const name of ['csc-group-activity','csc-sidebar-tools-mounted','resize','focus'])window.addEventListener(name,queue);
  document.addEventListener('focusout',e=>{if(root?.contains(e.target))queue();});
  document.addEventListener('transitionend',e=>{if(root?.contains(e.target))queue();});
  reflect();
}

function installProjectInbox(api,tools,menu){
  const node=(tag,text,kind)=>{
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    if(kind)el.className=kind;
    return el;
  };
  function button(text,action,kind){
    const b=node('button',text,kind);b.type='button';b.onclick=action;return b;
  }
  const uuid=id=>typeof id==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
  const activity=()=>window.cscGroupActivity?.snapshot?.()||{};
  const date=value=>value?new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';
  const clockValue=t=>typeof t==='number'?t:Date.parse(t);
  const join=parts=>parts.filter(Boolean).join(' · ');
  const waitingOn=api.featureStates?.next_chat_needing_me==='ready';
  if(waitingOn)installCleanerRecents(api,tools,menu);
  const launch=button('Project inbox',open);
  launch.id='csc-project-inbox-open';
  tools.append(launch);
  const css=node('style');
  css.textContent=`
    #csc-inbox{--line:color-mix(in srgb, currentColor 14%,transparent);--soft:color-mix(in srgb,currentColor 6%,transparent);
      --muted:color-mix(in srgb,currentColor 68%,transparent);--tone:light-dark(#116754,#80d9bf);
      display:flex;flex-direction:column;gap:14px;box-sizing:border-box;overflow:hidden;
      background:Canvas;color:CanvasText;border:1px solid var(--line);border-radius:16px;padding:clamp(14px,3vw,24px);
      width:min(760px,94vw);height:min(550px,88vh);margin:auto;font:14px/1.45 system-ui,sans-serif;box-shadow:0 12px 70px #0003}
    #csc-inbox:not([open]),#csc-inbox [hidden]{display:none!important}
    #csc-inbox::backdrop{background:#0007}
    #csc-inbox :is(header,nav,footer,.inbox-filters,.inbox-row){display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #csc-inbox header h2{flex:1;margin:0;font:650 21px/1.2 system-ui;letter-spacing:-.55px}
    #csc-inbox :is(button,input,select){font:inherit;color:inherit;min-width:0}
    #csc-inbox :where(button,select,input[type="search"]){padding:6px 11px;border:1px solid var(--line);border-radius:8px;background:Canvas}
    #csc-inbox :is(button,summary){cursor:pointer}
    #csc-inbox button:hover{background:var(--soft)}
    #csc-inbox button:disabled{opacity:.55;cursor:default}
    #csc-inbox nav{gap:4px;padding-bottom:10px;border-bottom:1px solid var(--line)}
    #csc-inbox nav button{border:0;font-weight:550;padding:6px 9px;color:var(--muted);font-size:13px}
    #csc-inbox nav button[aria-pressed=true]{background:color-mix(in srgb,var(--tone) 12%,transparent);color:var(--tone)}
    #csc-inbox .inbox-filters :is(select,input){flex:1 1 155px;max-width:100%}
    #csc-inbox :is(small,[role=status]){color:var(--muted);font-size:12px}
    #csc-inbox small{display:block;overflow-wrap:anywhere;white-space:normal;margin-top:3px}
    #csc-inbox .inbox-body{overflow:auto;flex:1;min-height:0;scrollbar-gutter:stable;overscroll-behavior:contain}
    #csc-inbox .inbox-row{border-bottom:1px solid var(--line);padding:9px 3px;flex-wrap:nowrap}
    #csc-inbox .inbox-link{padding:4px 6px;flex:1;text-align:start;border:0;overflow-wrap:anywhere}
    #csc-inbox .inbox-link strong{font-weight:550}
    #csc-inbox .inbox-row :is(input,time){flex:none}
    #csc-inbox input[type=checkbox],#csc-saved-views .csc-activity-order input[type=checkbox]{
      appearance:auto;width:15px;height:15px;flex-shrink:0;cursor:pointer;padding:0;vertical-align:middle;
      margin:2px;accent-color:light-dark(#156451,#88dbc4)}
    #csc-inbox .inbox-row:has(input:checked){background:color-mix(in srgb,var(--tone) 7%,transparent);border-radius:8px}
    #csc-inbox time{font-size:12px;color:var(--muted)}
    #csc-inbox details{border:1px solid var(--line);padding:12px 14px;border-radius:10px;margin-bottom:10px}
    #csc-inbox summary{font-weight:600;overflow-wrap:anywhere}
    #csc-inbox summary small{font-weight:400}
    #csc-inbox .inbox-tag{font-size:11px;color:var(--tone);font-weight:550;margin-inline-start:8px}
    #csc-inbox .inbox-empty{text-align:center;padding:36px 12px;color:var(--muted)}
    #csc-inbox footer{border-top:1px solid var(--line);padding-top:12px}
    #csc-inbox footer span{flex:1;min-width:110px}
    #csc-inbox button.inbox-primary{color:light-dark(#fff,#092c22);background:light-dark(#156451,#88dbc4);font-weight:600}
    #csc-inbox button.inbox-primary:hover{background:light-dark(#104d3f,#a6ead7)}
    #csc-inbox .inbox-more{margin-top:12px}
    @media(max-width:480px){#csc-inbox time{display:none}#csc-inbox header h2{font-size:17px}#csc-inbox{gap:10px}}
  `;
  document.head.append(css);
  let dialog;
  function open(){
    if(dialog?.open)return;
    const box=dialog=node('dialog'),heading=node('h2','Project inbox'),head=node('header'),nav=node('nav');
    box.id='csc-inbox';heading.id='csc-inbox-title';box.setAttribute('aria-labelledby',heading.id);
    nav.setAttribute('aria-label','Inbox filters');
    const filters=node('div',null,'inbox-filters'),query=node('input'),project=node('select');
    query.type='search';query.placeholder='Search chats and projects';query.setAttribute('aria-label',query.placeholder);
    project.setAttribute('aria-label','Filter by project');
    const duplicates=node('label'),only=node('input');only.type='checkbox';
    duplicates.append(only,' Same names only');duplicates.hidden=true;
    filters.append(query,project,duplicates);
    const status=node('div'),body=node('div',null,'inbox-body'),foot=node('footer'),selection=node('span');
    status.setAttribute('role','status');
    const refresh=button('Refresh',reload),close=button('Close',()=>box.close());
    const move=button('Review move…',reviewMove,'inbox-primary');
    const clear=button('Clear',()=>{selected.clear();render();});
    head.append(heading,refresh,close);foot.append(selection,clear,move);foot.hidden=true;
    box.append(head,nav,filters,status,body,foot);
    const tabs=new Map(),selected=new Set();
    let data,chats,groups,mode='unassigned',since,results,progress='',generation=0;
    const labels={unassigned:'Unassigned',waiting:'Needs my input',steps:'Open next steps',finished:'Finished since last visit',projects:'Projects'};
    const empty={unassigned:'Every local chat has a project.',waiting:'No chats are waiting for you.',steps:'No open next steps.',
      finished:'No newly completed chats in the projects you’ve visited.',projects:'No projects to compare.'};
    for(const [key,name] of Object.entries(labels)){
      if(key==='finished' && (!api.projectInsights || api.featureStates?.project_catchup==='unsupported'))continue;
      if(key==='waiting' && !waitingOn)continue;
      const tab=button(name,()=>{
        mode=key;body.scrollTop=0;render();
        if(data && mode==='finished' && !results)scan();
      });
      nav.append(tab);tabs.set(key,tab);
    }
    function projectLabel(id){
      const g=groups.get(id);
      if(!g)return id||'Unassigned';
      return g.same?join([g.name,g.folders[0]||g.cloud||'Local',g.id.slice(-6)]):g.name;
    }
    function describe(chat,includeProject=true){
      return join([includeProject?(chat.project?projectLabel(chat.project):'Unassigned'):'',chat.byFolder?'By folder':'',
        chat.pinned?'Pinned':'',...chat.sections||[],data.devices?.[chat.origin]]);
    }
    function selectedState(){
      foot.hidden=!selected.size;
      const items=[...selected].map(id=>chats.get(id));
      const pins=items.filter(c=>c.pinned).length,sections=items.filter(c=>c.sections?.length).length;
      selection.textContent=join([items.length+' selected',pins?pins+' pinned':'',sections?sections+' in sections':'']);
    }
    function reviewMove(){
      if(!selected.size || selected.size>500)return;
      const preview=node('div'),items=[...selected].map(id=>chats.get(id));
      preview.append(node('strong','Review selected chats'),node('small','Choose the destination in Mod Controls. No chats have been moved. Moving can replace the existing section or pin. Check the current memberships below.'));
      for(const chat of items){
        const line=node('div',null,'inbox-row'),title=node('div',chat.title);
        title.append(node('small',join([describe(chat),'Chat …'+chat.id.slice(-6)])));line.append(title);preview.append(line);
      }
      const next=button('Choose destination…',async()=>{
        next.disabled=true;
        try{
          await api.openModControls({action:'move-chats',chats:items.map(c=>c.id),scope:data.account});
          box.close();
        }catch{next.disabled=false;status.textContent='Could not open Mod Controls. Check Chat Sync and refresh the inbox.';}
      },'inbox-primary');
      nav.hidden=filters.hidden=true;body.replaceChildren(preview);body.scrollTop=0;
      foot.replaceChildren(selection,button('Back',()=>{nav.hidden=filters.hidden=false;foot.replaceChildren(selection,clear,move);render();}),next);
      status.textContent='Review before continuing';next.focus();
    }
    function go(chat,turn,role,item){
      box.close();
      if(turn && uuid(turn))window.dispatchEvent(new CustomEvent('csc-resume',{detail:{
        thread:chat.id,turn,role:role||'assistant',item:item||null,source:'project-inbox'}}));
      else api.openChat(chat.id);
    }
    function row(entry){
      const {chat,turn,role,item,detail,when}=entry,el=node('div',null,'inbox-row');
      if(api.openModControls && chats.has(chat.id)){
        const mark=node('input');mark.type='checkbox';mark.checked=selected.has(chat.id);mark.setAttribute('aria-label','Select '+chat.title);
        mark.onchange=()=>{
          if(mark.checked && selected.size>=500){mark.checked=false;status.textContent='Review up to 500 chats at once.';return;}
          if(mark.checked)selected.add(chat.id);else selected.delete(chat.id);
          for(const input of body.querySelectorAll('input[type=checkbox]'))if(input.value===chat.id)input.checked=mark.checked;
          selectedState();
        };
        mark.value=chat.id;el.append(mark);
      }
      const open=button('',()=>go(chat,turn,role,item),'inbox-link');
      open.append(node('strong',chat.title),node('small',join([detail,describe(chat,mode!=='projects')])));
      el.append(open);
      if(mode==='steps' && chat.step.count>1)el.append(button('All '+chat.step.count,()=>{
        box.close();window.dispatchEvent(new CustomEvent('csc-review',{detail:{thread:chat.id,view:'notes'}}));
      }));
      else if(when)el.append(node('time',date(when)));
      return el;
    }
    function appendPage(target,items,make){
      let shown=0;
      function page(){
        for(const entry of items.slice(shown,shown+40))target.append(make(entry));
        shown+=40;
        if(items.length>shown){
          const more=button('Show more',()=>{more.remove();page();},'inbox-more');target.append(more);
        }
      }
      page();
    }
    function projectCard(g){
      const card=node('details'),title=node('summary',g.name);
      if(g.same)title.append(node('span','Same name','inbox-tag'));
      const pins=g.rows.filter(c=>c.pinned).length,sections=new Set(g.rows.flatMap(c=>c.sections||[]));
      const origins=new Set(g.rows.map(c=>data.devices?.[c.origin]).filter(Boolean));
      title.append(node('small',join([g.rows.length+' local '+(g.rows.length===1?'chat':'chats'),pins+' pinned',...sections])),
        node('small',g.folders.join(' · ')||'No local folder recorded'),
        node('small',join([g.cloud?'Cloud backing '+g.cloud:'',g.shared?'Linked project …'+g.shared.slice(-6):'',g.localOnly?'Local only':'',...origins])),
        node('small','Project …'+g.id.slice(-6)));
      card.append(title);
      card.ontoggle=()=>{
        if(!card.open || card.childElementCount>1)return;
        card.append(node('small','Project ID '+g.id));
        if(!g.rows.length)card.append(node('small','No local chats to show.'));
        appendPage(card,g.rows,c=>row({chat:c,when:c.updated}));
      };
      return card;
    }
    function render(){
      if(!data || !box.open || nav.hidden)return;
      const state=activity(),needle=query.value.trim().toLowerCase();
      for(const [key,b] of tabs)b.setAttribute('aria-pressed',String(key===mode));
      project.hidden=mode==='unassigned'||mode==='projects';duplicates.hidden=mode!=='projects';
      const target=project.hidden?'':project.value;
      const matches=s=>!needle||s.toLowerCase().includes(needle);
      let entries=[],message='';
      if(mode==='projects'){
        entries=[...groups.values()].filter(g=>(!only.checked||g.same) &&
          matches(join([g.name,g.id,g.cloud,g.shared,...g.folders])));
        message=entries.length+' projects · '+entries.filter(g=>g.same).length+' with matching names';
      }else{
        if(mode==='unassigned')entries=data.chats.filter(c=>!c.project).map(chat=>({chat,when:chat.updated}));
        if(mode==='steps'){
          if(!data.stepsAvailable)message='Next steps could not be read. Refresh to retry.';
          entries=data.chats.filter(c=>c.step).map(chat=>({chat,turn:chat.step.turn,role:chat.step.role,
            detail:chat.step.text,when:chat.step.created})).sort((a,b)=>b.when-a.when);
        }
        if(mode==='waiting'){
          if(!state.waiting)message='Waiting for the desktop activity list.';
          for(const req of state.waiting||[]){
            if(!uuid(req.thread))continue;
            const chat=chats.get(req.thread)||{id:req.thread,title:req.title||'Untitled chat',
              project:req.groupKeys?.find(k=>k.startsWith('project:'))?.slice(8)};
            entries.push({chat,turn:req.turn,item:req.item,detail:req.prompt||req.label,when:req.since});
          }
        }
        if(mode==='finished'){
          const busy=new Set([...state.running||[],...[...state.waiting||[],...state.snoozed||[]].map(r=>r.thread)]);
          entries=(results||[]).filter(r=>!busy.has(r.chat.id)).sort((a,b)=>b.when-a.when);
          message=progress;
        }
        entries=entries.filter(e=>(!target||e.chat.project===target)&&matches(join([e.chat.title,e.detail,describe(e.chat)])));
      }
      body.replaceChildren();
      const noun=mode==='waiting'?'request':'chat';
      status.textContent=message||entries.length+' '+noun+(entries.length===1?'':'s');
      if(!entries.length && (!message||mode==='projects')){
        const filtered=needle||target||only.checked&&mode==='projects';
        body.append(node('p',filtered?'No matches for these filters.':empty[mode],'inbox-empty'));
      }
      appendPage(body,entries,mode==='projects'?projectCard:row);
      selectedState();
    }
    async function scan(){
      const token=generation,until=Date.now();
      results=[];
      const candidates=data.chats.filter(c=>since.has(c.project) && (!c.updated || c.updated+999>=since.get(c.project)));
      const active=()=>box.open && token===generation;
      let skipped=0;
      try{
        for(let i=0;i<candidates.length;i+=128){
          const threads=candidates.slice(i,i+128).map(c=>c.id);
          let cursor=null;
          do{
            progress='Checking completed turns… '+i+' of '+candidates.length;
            if(mode==='finished')render();
            const page=await api.projectInsights({op:'finished',threads,cursor,refresh:i===0 && !cursor});
            if(!active())return;
            for(const result of page.rows){
              const chat=chats.get(result.thread),when=clockValue(result.date);
              if(chat && when>since.get(chat.project) && when<=until)
                results.push({chat,turn:result.turn,role:result.role,detail:result.summary,when});
            }
            cursor=page.cursor;if(!cursor)skipped+=page.skipped||0;
          }while(cursor);
        }
        progress=skipped?'Could not read '+skipped+' chat histories.':'';
      }catch{if(active())progress='Could not finish checking history. Refresh to retry.';}
      if(active() && mode==='finished')render();
    }
    async function reload(){
      const token=++generation;
      data=null;selected.clear();results=null;progress='';body.replaceChildren();foot.hidden=true;
      nav.hidden=filters.hidden=false;foot.replaceChildren(selection,clear,move);
      status.textContent='Reading local chats…';refresh.disabled=true;
      try{
        const next=await api.savedViewData({inbox:true});
        if(!box.open||token!==generation)return;
        data={...next,chats:[...next.chats]};
        data.chats.sort((a,b)=>b.updated-a.updated||a.title.localeCompare(b.title));
        chats=new Map(data.chats.map(c=>[c.id,c]));groups=new Map();since=new Map();
        const names=new Map();
        for(const [id,name] of Object.entries(data.projects)){
          const key=name.trim().toLowerCase();
          names.set(key,(names.get(key)||0)+1);
          groups.set(id,{id,name,folders:[],...data.details[id],rows:[]});
        }
        for(const chat of data.chats)if(chat.project){
          if(!groups.has(chat.project))groups.set(chat.project,{id:chat.project,name:chat.project,folders:[],rows:[]});
          groups.get(chat.project).rows.push(chat);
        }
        groups=new Map([...groups].sort((a,b)=>a[1].name.localeCompare(b[1].name)));
        const prior=project.value;
        project.replaceChildren(new Option('All projects',''));
        for(const [id,g] of groups){
          g.same=names.get(g.name.trim().toLowerCase())>1;
          project.add(new Option(projectLabel(id),id));
          const from=window.cscProjectReview?.visitStart?.(data.account,id) ??
            Number(localStorage.getItem('codex.mods.project-visit.v1/'+data.account+'/'+id));
          if(Number.isSafeInteger(from)&&from>0&&from<=Date.now())since.set(id,from);
        }
        if(groups.has(prior))project.value=prior;
        render();if(mode==='finished')scan();
      }catch{if(token===generation)status.textContent='Could not read the inbox. Refresh to retry.';}
      finally{if(token===generation)refresh.disabled=false;}
    }
    function accountChanged(e){if((data?.account||api.effectsAccount)!==e.detail)box.close();}
    function changed(){if(['waiting','finished'].includes(mode))render();}
    query.oninput=project.onchange=only.onchange=()=>{body.scrollTop=0;render();};
    window.addEventListener('csc-effects-account',accountChanged);
    window.addEventListener('csc-group-activity',changed);
    box.addEventListener('close',()=>{
      ++generation;
      window.removeEventListener('csc-effects-account',accountChanged);
      window.removeEventListener('csc-group-activity',changed);
      box.remove();launch.focus();
    },{once:true});
    document.body.append(box);box.showModal();reload();query.focus();
  }
}
