// Native group arrays can also contain projects and pages. Only chat slots move.
function cscOrderChatSlots(items,keyOf,ranks,mode='activity') {
  if(mode==='manual')return items;
  const chats=items.filter(item=>ranks.has(keyOf(item)));
  if(chats.length<2)return items;
  chats.sort((a,b)=>{
    const left=ranks.get(keyOf(a)),right=ranks.get(keyOf(b));
    if(mode==='attention'){
      const l=left.state==='input'||left.state==='approval',r=right.state==='input'||right.state==='approval';
      if(l!==r)return Number(r)-Number(l);
      if(l&&left.since!==right.since)return left.since-right.since;
    }
    return Number(right.state==='active')-Number(left.state==='active')||right.at-left.at;
  });
  let i=0;
  const result=items.map(item=>ranks.has(keyOf(item))?chats[i++]:item);
  return result.some((item,j)=>item!==items[j])?result:items;
}

function createSidebarActivity(react,hooks,scope,native) {
  const globalPref='codex.mods.activity-order.v1',prefix='codex.mods.group-sort.v1.',empty=[];
  const codex='codex:thread:',cloud='chatgpt:conversation:';
  const snoozePrefix='codex.mods.request-snooze.v1.',snoozes=new Map();
  let expiryTimer;
  const validGroup=key=>typeof key==='string'&&/^(project|section):.{1,320}$/.test(key);
  const modes=new Set(['manual','activity','attention']);
  const stored=key=>{try{return localStorage.getItem(key);}catch{return null;}};
  const getMode=key=>{const value=validGroup(key)&&stored(prefix+key);return modes.has(value)?value:'inherit';};
  const effectiveMode=key=>{const mode=getMode(key);return mode==='inherit'?(stored(globalPref)==='manual'?'manual':'activity'):mode;};
  const sources=new Map(),clocks=new Map(),subscribers=new Set();
  let observedThreads=new Set();
  let revision=0,queued=false,current={groups:[],waiting:[],snoozed:[],running:[],runningSince:{},runningTurns:{}},serialized='';
  const subscribe=fn=>{subscribers.add(fn);return ()=>subscribers.delete(fn);};
  const changed=()=>{revision++;for(const fn of subscribers)fn();};
  window.addEventListener('csc-activity-order-changed',changed);
  window.addEventListener('storage',e=>{
    if(e.key===null){refreshSnoozes();changed();}
    else if(e.key?.startsWith(snoozePrefix))refreshSnoozes();
    else if(e.key===globalPref||e.key?.startsWith(prefix))changed();
  });
  function setMode(key,mode) {
    if(!validGroup(key)||(!modes.has(mode)&&mode!=='inherit'))return false;
    try{if(mode==='inherit')localStorage.removeItem(prefix+key);else localStorage.setItem(prefix+key,mode);}catch{return false;}
    window.dispatchEvent(new Event('csc-activity-order-changed'));return true;
  }
  const keyOf=(item,kind)=>{
    if(kind==='projectTasks')return codex+item.task.key;
    if(kind==='tasks')return codex+item.key;
    if(item.key)return item.key;
    if(item.kind==='local')return codex+item.threadKey;
    const target=item.target;
    return target?cloud+(target.kind==='optimistic'?target.conversationId:target.conversation?.id):null;
  };
  const isChat=key=>typeof key==='string'&&(key.startsWith(codex)||key.startsWith(cloud));
  const isWaiting=state=>state==='input'||state==='approval';
  function requestKey(row) {
    // A chat or a turn may receive several successive requests. Without a
    // native request or item identity, there is no safe target for a snooze.
    if(!isWaiting(row.state)||!row.thread||(!row.request&&!row.item))return null;
    const identity=row.identity||JSON.stringify([row.turn||'',row.request||'',row.item||'']);
    return JSON.stringify([row.hostId||'',row.thread,row.state,identity]);
  }
  function snoozedUntil(row) {
    if(!isWaiting(row.state))return 0;
    const until=snoozes.get(requestKey(row))||0;
    return until>Date.now()?until:0;
  }
  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    let earliest=Infinity;
    for(const until of snoozes.values())earliest=Math.min(earliest,until);
    if(Number.isFinite(earliest))expiryTimer=setTimeout(refreshSnoozes,Math.min(2147483647,Math.max(0,earliest-Date.now())));
  }
  function refreshSnoozes() {
    const updated=new Map(),expired=[],now=Date.now();
    try {
      for(let i=0;i<localStorage.length;i++){
        const key=localStorage.key(i);
        if(!key?.startsWith(snoozePrefix))continue;
        const until=Number(localStorage.getItem(key));
        if(Number.isSafeInteger(until)&&until>now)updated.set(key.slice(snoozePrefix.length),until);
        else expired.push(key);
      }
      for(const key of expired)if(!(Number(localStorage.getItem(key))>now))localStorage.removeItem(key);
    } catch { return; }
    const differs=updated.size!==snoozes.size||[...updated].some(([key,until])=>snoozes.get(key)!==until);
    if(differs){snoozes.clear();for(const [key,until] of updated)snoozes.set(key,until);}
    scheduleExpiry();
    if(differs){changed();queuePublish();}
  }
  function snooze(key,durationMs) {
    if(!Number.isSafeInteger(durationMs)||durationMs<=0)return false;
    const until=Date.now()+durationMs;
    if(!Number.isSafeInteger(until))return false;
    if(!key||![...current.waiting,...current.snoozed].some(row=>row.requestKey===key))return false;
    try{localStorage.setItem(snoozePrefix+key,String(until));}catch{return false;}
    refreshSnoozes();
    return true;
  }
  function wake(key) {
    if(!key||!snoozes.has(key))return false;
    try{localStorage.removeItem(snoozePrefix+key);}catch{return false;}
    refreshSnoozes();
    return true;
  }
  function requestsFor(row) {
    if(!isWaiting(row.state))return [];
    if(!row.others?.length)return [row];
    return [row,...row.others.map(detail=>({...row,...detail}))];
  }
  function clockKey(row) {
    return requestKey(row)||JSON.stringify([row.thread,row.state,row.turn||'']);
  }
  function stamp(row) {
    const old=clocks.get(clockKey(row)),token=JSON.stringify([row.turn||'',row.request||'']);
    if(old?.state===row.state&&old.token===token)return old.since;
    return Math.min(Date.now(),row.onset||(observedThreads.has(row.thread)?Date.now():row.at)||Date.now());
  }
  // Native optimistic and canonical keys can briefly refer to the same chat.
  function prefer(row,old){
    if(!old)return true;
    if(row.live!==old.live)return row.live;
    const priority=s=>isWaiting(s)?2:s==='active'?1:0;
    const delta=priority(row.state)-priority(old.state);
    if(delta)return delta>0;
    if((row.others?.length||0)!==(old.others?.length||0))return (row.others?.length||0)>(old.others?.length||0);
    if(Boolean(row.prompt)!==Boolean(old.prompt))return Boolean(row.prompt);
    return row.at>=old.at;
  }
  function publish(){
    queued=false;
    const rows=new Map(),groups=new Map();
    for(const source of sources.values()){
      for(const group of source.groups){
        let merged=groups.get(group.key);
        if(!merged){merged={key:group.key,label:group.label||'',keys:new Set()};groups.set(group.key,merged);}
        if(group.label)merged.label=group.label;
        for(const key of group.keys)merged.keys.add(key);
      }
      for(const row of source.rows){
        const prev=rows.get(row.key);
        // Group renderers may know paged cloud rows that the main sidebar does not.
        if(prefer(row,prev))rows.set(row.key,row);
      }
    }
    const byThread=new Map();
    for(const row of rows.values())if(prefer(row,byThread.get(row.thread)))byThread.set(row.thread,row);
    const waiting=[],snoozed=[],running=[],runningSince={},runningTurns={},byChat=new Map(),activeClocks=new Set();
    const summaries=Array.from(groups.values(),group=>{
      const members=[];let active=0,blocked=0;
      const added=new Set();
      for(const key of group.keys){
        const row=byThread.get(rows.get(key)?.thread);
        if(!row)continue;
        if(!byChat.has(row.thread))byChat.set(row.thread,[]);if(!byChat.get(row.thread).includes(group.key))byChat.get(row.thread).push(group.key);
        if(added.has(row.thread))continue;
        added.add(row.thread);
        members.push(row.thread);
        if(row.state==='active')active++;else if(requestsFor(row).some(request=>!snoozedUntil(request)))blocked++;
      }
      return {key:group.key,label:group.label,members,running:active,waiting:blocked};
    }).sort((a,b)=>a.key.localeCompare(b.key));
    function recordTime(row) {
      const since=stamp(row),id=clockKey(row),token=JSON.stringify([row.turn||'',row.request||'']);
      clocks.set(id,{state:row.state,token,since});activeClocks.add(id);return since;
    }
    for(const chat of byThread.values()){
      if(chat.state==='active'){
        running.push(chat.thread);runningSince[chat.thread]=recordTime(chat);
        if(chat.turn)runningTurns[chat.thread]=chat.turn;
      }
      const groupKeys=byChat.get(chat.thread)||[],project=groupKeys.find(k=>k.startsWith('project:'));
      for(const row of requestsFor(chat)){
        const since=recordTime(row),until=snoozedUntil(row),list=until?snoozed:waiting;
        list.push({requestKey:requestKey(row),until:until||null,key:row.key,thread:row.thread,kind:row.state,route:row.route||null,hostId:row.hostId||null,title:row.title||'',prompt:row.prompt||'',label:row.prompt||(row.state==='approval'?'Approval requested':'Input requested'),project:groups.get(project)?.label||'',since,groupKeys,turn:row.turn||null,item:row.item||null,nativeOrder:row.nativeOrder??0});
      }
    }
    observedThreads=new Set([...byThread.values()].filter(row=>row.live).map(row=>row.thread));
    for(const key of clocks.keys())if(!activeClocks.has(key))clocks.delete(key);
    waiting.sort((a,b)=>a.since-b.since||a.thread.localeCompare(b.thread)||a.nativeOrder-b.nativeOrder);running.sort();
    snoozed.sort((a,b)=>a.until-b.until||a.since-b.since||a.thread.localeCompare(b.thread));
    const next={groups:summaries,waiting,snoozed,running,runningSince,runningTurns},fingerprint=JSON.stringify(next);
    if(fingerprint!==serialized){serialized=fingerprint;current=next;window.dispatchEvent(new Event('csc-group-activity'));}
  }
  const queuePublish=()=>{if(!queued){queued=true;queueMicrotask(publish);}};
  const api={getMode,effectiveMode,setMode,snooze,wake,snapshot:()=>current};
  window.cscGroupActivity=api;
  refreshSnoozes();
  window.addEventListener('focus',refreshSnoozes);
  window.addEventListener('pageshow',refreshSnoozes);

  const activity=hooks.i1(scope,({entries,catalog},{get})=>{
    const ids=entries.filter(x=>x.key.startsWith(cloud)).map(x=>x.key.slice(cloud.length));
    const statuses=ids.length?get(native.cloudStatuses(),ids):empty;
    const candidates=catalog?native.liveChats(get):null;
    const seen=new Set();
    let ci=0;
    const rows=entries.map(({key,at,title,route,state})=>{
      if(key.startsWith(cloud))return {key,thread:key,state:statuses[ci++]||'idle',at,title,route,live:true};
      const localKey=key.slice(codex.length),id=localKey.replace(/^local:/,''),cached=candidates?.get(localKey);
      seen.add(localKey);
      if(catalog&&!cached&&!isWaiting(state)&&state!=='active')return {key,thread:id,state:'idle',at,title,live:false};
      const data=native.local(get,localKey,id,cached);
      return {...data,key,thread:data.thread||id,title:data.title||title,at:Math.max(data.at||0,at),live:true};
    });
    // The current sidebar may be showing one project or Unreads. The global
    // queue still includes live requests in other chats, even with zero rows.
    for(const [localKey,cached] of candidates||empty){
      if(seen.has(localKey))continue;
      const data=native.local(get,localKey,cached.thread,cached);
      if(isWaiting(data.state)||data.state==='active')rows.push({...data,key:codex+localKey,thread:data.thread||cached.thread,
        title:data.title||cached.title||'',at:data.at||cached.at||0,live:true,unlisted:true});
    }
    return rows;
  },{autoDispose:true,isEqual:(a,b)=>a===b||a?.length===b?.length&&a?.every((v,i)=>{
    const w=b[i];return v.key===w.key&&v.state===w.state&&v.at===w.at&&v.thread===w.thread&&v.hostId===w.hostId&&v.title===w.title&&v.route===w.route&&v.live===w.live&&v.unlisted===w.unlisted&&v.turn===w.turn&&v.item===w.item&&v.prompt===w.prompt&&v.request===w.request&&v.identity===w.identity&&v.nativeOrder===w.nativeOrder&&v.onset===w.onset&&(v.others===w.others||JSON.stringify(v.others)===JSON.stringify(w.others));
  })});
  function useRecords(rows,kind,catalog,available=true) {
    const last=react.useRef(null);
    const spec=react.useMemo(()=>{
      const entries=available?rows.flatMap(item=>{
        const key=keyOf(item,kind);
        if(!isChat(key))return [];
        const target=item.target,chat=target?.conversation;
        return [{key,at:Number.isFinite(item.recencyAt)?item.recencyAt:0,title:item.title||chat?.title||'',route:item.route||target?.route||null,state:item.attentionState||''}];
      }):empty;
      const previous=last.current;
      if(previous&&previous.catalog===catalog&&entries.length===previous.entries.length&&entries.every((v,i)=>{const p=previous.entries[i];return v.key===p.key&&v.at===p.at&&v.title===p.title&&v.route===p.route&&v.state===p.state;}))return previous;
      return last.current={entries,catalog};
    },[rows,kind,catalog,available]);
    return hooks._U(spec.catalog||spec.entries.length?activity:null,spec)||empty;
  }
  function usePublish(rows,groups){
    const id=react.useRef(Symbol());
    react.useEffect(()=>{sources.set(id.current,{rows,groups});queuePublish();return ()=>{sources.delete(id.current);queuePublish();};},[rows,groups]);
  }
  function rank(records){
    return new Map(records.filter(row=>!row.unlisted).map(row=>{
      const eligible=requestsFor(row).filter(request=>!snoozedUntil(request));
      const state=eligible[0]?.state||(isWaiting(row.state)?'idle':row.state);
      const since=eligible.reduce((at,request)=>Math.min(at,stamp(request)),Infinity);
      return [row.key,{state,at:row.at,since}];
    }));
  }
  function useRows(rows,kind,groupKey,available=true) {
    const tick=react.useSyncExternalStore(subscribe,()=>revision,()=>0);
    const records=useRecords(rows,kind,false,available);
    const groups=react.useMemo(()=>available&&validGroup(groupKey)?[{key:groupKey,keys:records.map(r=>r.key)}]:empty,[groupKey,records,available]);
    usePublish(records,groups);
    return react.useMemo(()=>{
      const mode=effectiveMode(groupKey);
      return available&&mode!=='manual'?cscOrderChatSlots(rows,x=>keyOf(x,kind),rank(records),mode):rows;
    },[rows,records,kind,groupKey,available,tick]);
  }
  function useSections(view){
    const tick=react.useSyncExternalStore(subscribe,()=>revision,()=>0),sections=view.customSectionsState.sections;
    const inventory=react.useMemo(()=>{
      const groups=new Map(),entries=new Map();
      const add=(key,label,keys)=>{if(!groups.has(key))groups.set(key,{key,label,keys:new Set()});const g=groups.get(key);if(label)g.label=label;for(const id of keys)if(isChat(id))g.keys.add(id);};
      for(const s of sections)add('section:'+s.id,s.name,s.itemKeys);
      for(const g of [...view.allCodexProjectGroups||[],...view.orderedPinnedProjectGroups||[]])add('project:'+g.projectId,g.label,(g.threadKeys||[]).map(k=>codex+k));
      for(const g of view.chatGptProjectTargets||[]){const p=g.project.gizmo;add('project:'+p.id,p.display?.name,(g.localThreadKeys||[]).map(k=>codex+k));}
      const tasks=new Map((view.chatOrderInput?.tasks||[]).map(t=>[codex+t.key,t]));
      for(const entry of view.entries){
        if(entry.kind!=='conversation')continue;
        const key=entry.key,raw=view.conversationByKey?.get(key)?.target;
        const title=raw?.title||raw?.conversation?.title||tasks.get(key)?.summary?.title||'';
        entries.set(key,{...entry,title,route:raw?.route||null});
        if(entry.projectKey){const project=entry.projectKey.replace(/^(codex|chatgpt):project:/,'project:');if(project.startsWith('project:'))add(project,'',[key]);}
      }
      return {entries:[...entries.values()],groups:[...groups.values()]};
    },[view,sections]);
    const records=useRecords(inventory.entries,'entries',true);
    usePublish(records,inventory.groups);
    return react.useMemo(()=>{
      const ranks=rank(records);
      const ordered=sections.map(s=>{
        const keys=cscOrderChatSlots(s.itemKeys,key=>key,ranks,effectiveMode('section:'+s.id));
        return keys===s.itemKeys?s:{...s,itemKeys:keys};
      });
      if(!ordered.some((s,i)=>s!==sections[i]))return view;
      const result={...view,customSectionsState:{...view.customSectionsState,sections:ordered}};
      // Newer desktops render a filtered list of references to the same sections.
      // Keep that list in native order and never reinsert hidden sections.
      if(view.visibleCustomSections===sections)result.visibleCustomSections=ordered;
      else if(Array.isArray(view.visibleCustomSections)){
        const replacements=new Map(sections.map((s,i)=>[s,ordered[i]]));
        result.visibleCustomSections=view.visibleCustomSections.map(s=>replacements.get(s)??s);
      }
      return result;
    },[view,sections,records,tick]);
  }
  return {useRows,useSections};
}

// Only native pending requests contribute prompts. Conversation content and tool output
// are deliberately outside this selector, which runs for every mounted sidebar.
function cscRequestDetails(pending,requests,state,turn,classifyMcp) {
  const question=/^(item\/tool\/(requestUserInput|requestOptionPicker)|mcpServer\/elicitation\/request)$/;
  const approval=/^(item\/(permissions|commandExecution|fileChange)\/requestApproval|execCommandApproval|applyPatchApproval|mcpServer\/elicitation\/request)$/;
  const raw=(Array.isArray(requests)?requests:[]).filter(r=>r&&r.completed!==true&&typeof r.method==='string');
  const matching=raw.filter(r=>{
    if(!(state==='input'?question:approval).test(r.method))return false;
    if(pending?.source==='mcp')return r.method==='mcpServer/elicitation/request';
    if(pending?.source==='permission')return r.method==='item/permissions/requestApproval';
    if(pending?.source==='approval')return !['item/permissions/requestApproval','mcpServer/elicitation/request'].includes(r.method);
    return true;
  });
  const async=pending?.questionKey;
  const primary=async?.itemId?null:(matching.find(r=>pending?.requestId!=null&&String(r.id)===String(pending.requestId))||
    matching.findLast(r=>r.params?.turnId===turn)||matching.at(-1));
  function details(request,kind,token) {
    const p=request?.params||{},text=kind==='input'?(p.questions?.[0]?.question||p.question||p.message):(p.reason||p.justification||p.message);
    const time=request?.createdAt??request?.timestamp,number=typeof time==='string'?Date.parse(time):time;
    const onset=Number.isFinite(number)&&number>0?(number<1e11?number*1000:number):0;
    return {state:kind,nativeOrder:raw.indexOf(request),prompt:typeof text==='string'?text.trim().slice(0,500):'',request:String(token??''),onset,turn:p.turnId||turn||null,item:p.itemId||null};
  }
  const selected=async?.itemId?
    {state,prompt:'',request:String(async.itemId),identity:JSON.stringify(['async',async.entityKey||'',async.itemId]),onset:0,turn,item:async.itemId}:
    details(primary,state,primary?.id??pending?.requestId);
  // The native selected banner describes one request. A chat can still have
  // additional live RPC requests, including simultaneous approvals in a turn.
  const others=[],seen=new Set(primary?.id==null?[]:[String(primary.id)]);
  for(const request of raw){
    if(request===primary||request.id==null||seen.has(String(request.id)))continue;
    const isMcp=request.method==='mcpServer/elicitation/request';
    const kind=isMcp?classifyMcp?.(request.params):question.test(request.method)?'input':approval.test(request.method)?'approval':null;
    if(!kind)continue;
    seen.add(String(request.id));
    others.push({...details(request,kind,request.id),identity:null});
  }
  return others.length?{...selected,others}:selected;
}
