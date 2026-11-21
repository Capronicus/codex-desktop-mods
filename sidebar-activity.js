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
  const validGroup=key=>typeof key==='string'&&/^(project|section):.{1,320}$/.test(key);
  const modes=new Set(['manual','activity','attention']);
  const stored=key=>{try{return localStorage.getItem(key);}catch{return null;}};
  const getMode=key=>{const value=validGroup(key)&&stored(prefix+key);return modes.has(value)?value:'inherit';};
  const effectiveMode=key=>{const mode=getMode(key);return mode==='inherit'?(stored(globalPref)==='manual'?'manual':'activity'):mode;};
  const sources=new Map(),clocks=new Map(),subscribers=new Set();
  let revision=0,queued=false,current={groups:[],waiting:[],running:[],runningSince:{},runningTurns:{}},serialized='';
  const subscribe=fn=>{subscribers.add(fn);return ()=>subscribers.delete(fn);};
  const changed=()=>{revision++;for(const fn of subscribers)fn();};
  window.addEventListener('csc-activity-order-changed',changed);
  window.addEventListener('storage',e=>{if(e.key===null||e.key===globalPref||e.key?.startsWith(prefix))changed();});
  function setMode(key,mode) {
    if(!validGroup(key)||(!modes.has(mode)&&mode!=='inherit'))return false;
    try{if(mode==='inherit')localStorage.removeItem(prefix+key);else localStorage.setItem(prefix+key,mode);}catch{return false;}
    window.dispatchEvent(new Event('csc-activity-order-changed'));return true;
  }
  const keyOf=(item,kind)=>{
    if(kind==='tasks')return codex+item.key;
    if(item.key)return item.key;
    if(item.kind==='local')return codex+item.threadKey;
    const target=item.target;
    return target?cloud+(target.kind==='optimistic'?target.conversationId:target.conversation?.id):null;
  };
  const isChat=key=>typeof key==='string'&&(key.startsWith(codex)||key.startsWith(cloud));
  const isWaiting=state=>state==='input'||state==='approval';
  function stamp(row) {
    const old=clocks.get(row.thread),token=JSON.stringify([row.turn||'',row.request||'']);
    if(old?.state===row.state&&old.token===token)return old.since;
    return Math.min(Date.now(),row.onset||(old?.live?Date.now():row.at)||Date.now());
  }
  // Native optimistic and canonical keys can briefly refer to the same chat.
  function prefer(row,old){
    if(!old)return true;
    if(row.live!==old.live)return row.live;
    const priority=s=>isWaiting(s)?2:s==='active'?1:0;
    const delta=priority(row.state)-priority(old.state);
    if(delta)return delta>0;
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
    const waiting=[],running=[],runningSince={},runningTurns={},byChat=new Map();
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
        if(row.state==='active')active++;else if(isWaiting(row.state))blocked++;
      }
      return {key:group.key,label:group.label,members,running:active,waiting:blocked};
    }).sort((a,b)=>a.key.localeCompare(b.key));
    for(const row of byThread.values()){
      const since=stamp(row),token=JSON.stringify([row.turn||'',row.request||'']);
      clocks.set(row.thread,{state:row.state,token,since,live:row.live});
      if(row.state!=='active'&&!isWaiting(row.state))continue;
      if(row.state==='active'){running.push(row.thread);runningSince[row.thread]=since;if(row.turn)runningTurns[row.thread]=row.turn;continue;}
      const groupKeys=byChat.get(row.thread)||[],project=groupKeys.find(k=>k.startsWith('project:'));
      waiting.push({key:row.key,thread:row.thread,kind:row.state,route:row.route||null,hostId:row.hostId||null,title:row.title||'',prompt:row.prompt||'',label:row.prompt||(row.state==='approval'?'Approval requested':'Input requested'),project:groups.get(project)?.label||'',since,groupKeys,turn:row.turn||null,item:row.item||null});
    }
    for(const key of clocks.keys())if(!byThread.has(key))clocks.delete(key);
    waiting.sort((a,b)=>a.since-b.since||a.thread.localeCompare(b.thread));running.sort();
    const next={groups:summaries,waiting,running,runningSince,runningTurns},fingerprint=JSON.stringify(next);
    if(fingerprint!==serialized){serialized=fingerprint;current=next;window.dispatchEvent(new Event('csc-group-activity'));}
  }
  const queuePublish=()=>{if(!queued){queued=true;queueMicrotask(publish);}};
  const api={getMode,effectiveMode,setMode,snapshot:()=>current};
  window.cscGroupActivity=api;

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
    const w=b[i];return v.key===w.key&&v.state===w.state&&v.at===w.at&&v.thread===w.thread&&v.hostId===w.hostId&&v.title===w.title&&v.route===w.route&&v.live===w.live&&v.unlisted===w.unlisted&&v.turn===w.turn&&v.item===w.item&&v.prompt===w.prompt&&v.request===w.request&&v.onset===w.onset;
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
    return new Map(records.filter(row=>!row.unlisted).map(row=>[row.key,{state:row.state,at:row.at,since:isWaiting(row.state)?stamp(row):0}]));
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
      return ordered.some((s,i)=>s!==sections[i])?{...view,customSectionsState:{...view.customSectionsState,sections:ordered}}:view;
    },[view,sections,records,tick]);
  }
  return {useRows,useSections};
}

// Only native pending requests contribute prompts. Conversation content and tool output
// are deliberately outside this selector, which runs for every mounted sidebar.
function cscRequestDetails(pending,requests,state,turn) {
  const question=/^(item\/tool\/(requestUserInput|requestOptionPicker)|mcpServer\/elicitation\/request)$/;
  const approval=/^(item\/(permissions|commandExecution|fileChange)\/requestApproval|execCommandApproval|applyPatchApproval|mcpServer\/elicitation\/request)$/;
  const candidates=(Array.isArray(requests)?requests:[]).filter(r=>(state==='input'?question:approval).test(r?.method));
  const request=candidates.find(r=>pending?.requestId!=null&&String(r.id)===String(pending.requestId))||candidates.find(r=>r.params?.turnId===turn)||candidates[0];
  const p=request?.params||{},text=state==='input'?(p.questions?.[0]?.question||p.question||p.message):(p.reason||p.justification||p.message);
  const token=pending?.requestId??request?.id??pending?.questionKey?.itemId??'';
  const time=request?.createdAt??request?.timestamp,number=typeof time==='string'?Date.parse(time):time;
  const onset=typeof number==='number'&&Number.isFinite(number)&&number>0?(number<1e11?number*1000:number):0;
  return {prompt:typeof text==='string'?text.trim().slice(0,500):'',request:String(token),onset,
    turn:p.turnId||turn||null,item:pending?.questionKey?.itemId||p.itemId||null};
}
