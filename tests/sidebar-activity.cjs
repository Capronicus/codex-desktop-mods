const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const contents=fs.readFileSync(path.join(__dirname,'../sidebar-activity.js'),'utf8');
const storage=new Map(),events=new EventTarget(),pendingTasks=[],effects=[];
const dom={window:events,Event,Date,setTimeout,clearTimeout,queueMicrotask:fn=>pendingTasks.push(fn),localStorage:{
  get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,
  getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)
}};
const {create,details}=vm.runInNewContext(contents+';({create:createSidebarActivity,details:cscRequestDetails})',dom);
const states=new Map(),ages=new Map(),metadata=new Map(),live=new Map(),references=new Map(),cleanups=new Map();
let component,hookIndex;
const render=(id,fn)=>{component=id;hookIndex=0;const output=fn();while(effects.length)effects.shift()();while(pendingTasks.length)pendingTasks.shift()();return output;};
const react={useMemo:fn=>fn(),useRef:val=>{const key=component+hookIndex++;if(!references.has(key))references.set(key,{current:val});return references.get(key);},
 useSyncExternalStore:(_,read)=>read(),useEffect:fn=>{const key=component+hookIndex++;effects.push(()=>{cleanups.get(key)?.();cleanups.set(key,fn());});}};
const cloudStatus={},get=(_,ids)=>ids.map(k=>states.get(k)||'idle');
const native={cloudStatuses:()=>cloudStatus,liveChats:()=>live,local:(_,key)=>({state:states.get(key)||'idle',at:ages.get(key)||0,...metadata.get(key)})};
const hooks={i1:(_,fn)=>fn,_U:(fn,spec)=>fn?fn(spec,{get}):null},activity=create(react,hooks,{},native),api=events.cscGroupActivity;
const a='local:a',b='local:b',c='local:c',d='local:d',prefix='codex:thread:',g='chatgpt:conversation:g1';
for(const [key,ts] of [[a,2],[b,7],[c,30],[d,30]]){ages.set(key,ts);live.set(key,{thread:key.slice(6),hostId:'local'});}
const local=[b,c,d,a].map(key=>Object.freeze({key}));Object.freeze(local);
const ids=arr=>Array.from(arr,r=>r.key);
const rows=(group='project:p')=>render('project',()=>activity.useRows(local,'tasks',group));
states.set(a,'active');states.set('g1','active');
assert.deepEqual(ids(rows()),[a,c,d,b]);assert.deepEqual(ids(local),[b,c,d,a]);
const wrapped=local.map(task=>({task}));
const projectRows=render('wrapped',()=>activity.useRows(wrapped,'projectTasks','project:p'));
assert.deepEqual(ids(projectRows.map(row=>row.task)),[a,c,d,b]);
assert.deepEqual(ids(wrapped.map(row=>row.task)),[b,c,d,a]);
states.set(a,'idle');states.set(b,'active');assert.deepEqual(ids(rows()),[b,c,d,a]);
const project='chatgpt:project:p',page='space:a:b:c',section={id:'s',name:'Review',itemKeys:[prefix+c,project,g,page,prefix+a,prefix+b]};
const view={entries:[...local.map(r=>({kind:'conversation',key:prefix+r.key})),{kind:'conversation',key:g,recencyAt:10}],chatOrderInput:{tasks:[]},
 allCodexProjectGroups:[{projectId:'p',label:'Repo',threadKeys:[a,b,c,d]}],customSectionsState:{sections:[section],collapsedSectionIds:['preserved']},layout:{pinnedKeys:['preserved']}};
const sidebar=()=>render('sidebar',()=>activity.useSections(view));
const keys=()=>Array.from(sidebar().customSectionsState.sections[0].itemKeys);
assert.deepEqual(keys(),[g,project,prefix+b,page,prefix+c,prefix+a]);
const hidden={id:'hidden',itemKeys:[]},other={id:'other',itemKeys:[]};
const filteredView={...view,customSectionsState:{sections:[hidden,section,other]},visibleCustomSections:[other,section]};
const visible=render('sidebar',()=>activity.useSections(filteredView)).visibleCustomSections;
assert.deepEqual(Array.from(visible,s=>s.id),['other','s']);
assert.deepEqual(Array.from(visible[1].itemKeys),keys());
assert.equal(visible[0],other);
assert.equal(filteredView.visibleCustomSections[1],section);
assert.deepEqual(section.itemKeys,[prefix+c,project,g,page,prefix+a,prefix+b]);
const fullView=render('sidebar',()=>activity.useSections({...view,visibleCustomSections:view.customSectionsState.sections}));
assert.equal(fullView.visibleCustomSections,fullView.customSectionsState.sections);
assert.equal(sidebar().layout,view.layout);assert.equal(sidebar().customSectionsState.collapsedSectionIds,view.customSectionsState.collapsedSectionIds);
assert.equal(api.getMode('project:p'),'inherit');assert.equal(api.effectiveMode('project:p'),'activity');
assert.equal(api.setMode('section:s','manual'),true);assert.equal(sidebar(),view);
assert.deepEqual(ids(rows()),[b,c,d,a]);assert.equal(api.setMode('not-a-group','manual'),false);assert.equal(api.setMode('project:p','invalid'),false);
const global='codex.mods.activity-order.v1';storage.set(global,'manual');events.dispatchEvent(new Event('csc-activity-order-changed'));
assert.equal(rows(),local);assert.equal(sidebar(),view);
// Local runtime/host signals continue to update even in manual mode.
states.set(a,'approval');states.set(c,'input');states.set(d,'unread');
metadata.set(a,{onset:1200,prompt:'Permit file edit?',request:'approval:1',item:'edit',turn:'turn-a',title:'Older thread'});
metadata.set(c,{onset:800,prompt:'Which file?',request:'question:1',item:'ask',turn:'turn-c'});
metadata.set(b,{turn:'turn-b'});
rows();sidebar();
let snapshot=api.snapshot();
assert.deepEqual(Array.from(snapshot.waiting,r=>r.thread),['c','a']);
assert.equal(snapshot.waiting[0].turn,'turn-c');assert.equal(snapshot.waiting[0].item,'ask');assert.equal(snapshot.waiting[0].label,'Which file?');
assert.equal(snapshot.waiting[0].since,800);assert.deepEqual([...snapshot.waiting[0].groupKeys].sort(),['project:p','section:s']);
assert.equal(snapshot.runningTurns.b,'turn-b');assert(snapshot.running.includes(g));
assert.equal(snapshot.groups.find(g=>g.key==='section:s').waiting,2);assert.equal(snapshot.groups.find(g=>g.key==='project:p').running,1);
api.setMode('section:s','attention');
assert.deepEqual(keys(),[prefix+c,project,prefix+a,page,g,prefix+b]);
api.setMode('project:p','attention');assert.deepEqual(ids(rows()),[c,a,b,d]);
// Two actual RPCs on one turn retain independent identities and one waiting-chat count.
const pendingInputs=[
 {id:41,method:'item/tool/requestUserInput',params:{turnId:'t',itemId:'q',questions:[{question:'Which name?'}]}},
 {id:42,method:'item/permissions/requestApproval',params:{turnId:'t',itemId:'p',reason:'Allow the test?'}},
 {id:43,method:'mcpServer/elicitation/request',completed:true,params:{turnId:'t',message:'Already done'}},
 {id:44,method:'mcpServer/elicitation/request',params:{turnId:'t',message:'Choose a size'}}];
const both=details({source:'userInput',requestId:41},pendingInputs,'input','t',()=> 'input');
assert.deepEqual(Array.from(both.others,r=>r.state),['approval','input']);
metadata.set(c,{...both,onset:800});rows();sidebar();
let prompts=api.snapshot().waiting.filter(r=>r.thread==='c');
assert.equal(prompts.length,3);assert.equal(api.snapshot().groups.find(g=>g.key==='project:p').waiting,2);
const firstKey=prompts.find(r=>r.prompt==='Which name?').requestKey,approvalKey=prompts.find(r=>r.prompt==='Allow the test?').requestKey,mcpKey=prompts.find(r=>r.prompt==='Choose a size').requestKey;
assert(api.snooze(firstKey,15000));rows();sidebar();
assert.equal(api.snapshot().waiting.filter(r=>r.thread==='c').length,2);
assert.equal(api.snapshot().groups.find(g=>g.key==='project:p').waiting,2);assert(ids(rows()).indexOf(c)<ids(rows()).indexOf(b));
assert(api.snooze(approvalKey,15000));assert(api.snooze(mcpKey,15000));rows();sidebar();
assert.equal(api.snapshot().waiting.filter(r=>r.thread==='c').length,0);assert.equal(api.snapshot().groups.find(g=>g.key==='project:p').waiting,1);
metadata.set(c,details({source:'permission'},[pendingInputs[1]],'approval','t'));states.set(c,'approval');rows();sidebar();
assert.equal(api.snapshot().snoozed.find(r=>r.thread==='c').requestKey,approvalKey);
assert(api.wake(approvalKey));rows();sidebar();assert.equal(api.snapshot().waiting.find(r=>r.thread==='c').prompt,'Allow the test?');
api.wake(firstKey);api.wake(mcpKey);metadata.set(c,{onset:800,prompt:'Which file?',request:'question:1',item:'ask',turn:'turn-c'});states.set(c,'input');rows();sidebar();
const original=api.snapshot().waiting[0].requestKey;
assert(api.snooze(original,3600000));rows();sidebar();
assert.deepEqual(Array.from(api.snapshot().waiting,r=>r.thread),['a']);
assert.deepEqual(Array.from(api.snapshot().snoozed,r=>r.thread),['c']);
assert.equal(api.snapshot().groups.find(g=>g.key==='section:s').waiting,1);
assert.deepEqual(ids(rows()),[a,b,c,d]);assert.equal(states.get(c),'input');
metadata.set(c,{...metadata.get(c),request:'question:2'});rows();sidebar();
assert.equal(api.snapshot().waiting[0].thread,'c');assert.notEqual(api.snapshot().waiting[0].requestKey,original);
assert.equal(api.snapshot().snoozed.length,0);
// A restarted RPC transport may reuse an ordinal for a new tool item.
metadata.set(c,{...metadata.get(c),request:'question:1',item:'replacement'});rows();sidebar();
assert.notEqual(api.snapshot().waiting[0].requestKey,original);assert.equal(api.snapshot().snoozed.length,0);
assert.equal(api.snooze(original,3000),false);assert.equal(api.snooze(null,10),false);assert.equal(api.snooze(original,Infinity),false);
assert.equal(api.wake(original),true);
metadata.set(c,{...metadata.get(c),request:'question:1',item:'ask'});rows();sidebar();
assert(api.snooze(original,3600000));rows();sidebar();assert(api.wake(original));rows();sidebar();
assert.deepEqual(ids(rows()),[c,a,b,d]);
states.set(c,'idle');rows();sidebar();assert.deepEqual(Array.from(api.snapshot().waiting,r=>r.thread),['a']);assert.equal(api.snapshot().waiting[0].since,1200);
states.set(a,'idle');rows();sidebar();assert.equal(api.snapshot().waiting.length,0);
api.setMode('section:s','inherit');api.setMode('project:p','inherit');assert.equal(sidebar(),view);assert.equal(rows(),local);
storage.delete(global);events.dispatchEvent(new Event('csc-activity-order-changed'));
const afterReload={customSectionsState:{sections:[{id:'r',itemKeys:[prefix+b,prefix+a]}]},entries:[
 {kind:'conversation',key:prefix+b,attentionState:'idle',recencyAt:110},{kind:'conversation',key:prefix+a,attentionState:'idle',recencyAt:15}]};
states.set(a,'active');states.set(b,'idle');ages.set(a,90);ages.set(b,20);
const reloaded=()=>render('sidebar',()=>activity.useSections(afterReload));
assert.deepEqual([...reloaded().customSectionsState.sections[0].itemKeys],[prefix+a,prefix+b]);
states.set(a,'idle');assert.equal(reloaded(),afterReload);
const requests=[{id:2,method:'item/tool/requestUserInput',params:{turnId:'t',itemId:'i',questions:[{question:'How many files?'}]}},{id:4,method:'item/commandExecution/requestApproval',params:{reason:'Read the test report?',command:'hidden arguments'}},{id:7,method:'other',params:{message:'unrelated contents'}}];
assert.equal(details({requestId:'2'},requests,'input','t').prompt,'How many files?');
assert.equal(details(null,requests,'approval',null).prompt,'Read the test report?');
assert.equal(details(null,[requests[2]],'approval',null).prompt,'');
assert.equal(details({questionKey:{itemId:'async'}},[],'input','t').item,'async');
console.log('PASS group modes and inheritance, native slots, running and waiting snapshots, oldest true requests, prompt selection, local and cloud activity');

// Native host-cache chats must remain discoverable through an empty sidebar filter.
// A pending canonical alias wins over an older active optimistic row in all counts.
for(const key of [...cleanups.keys()]){cleanups.get(key)();cleanups.delete(key);}
const filtered={customSectionsState:{sections:[]},entries:[]};
live.clear();live.set('local:outside',{thread:'outside',hostId:'local',title:'Hidden by filter'});
states.set('local:outside','approval');
metadata.set('local:outside',{turn:'t-out',request:'r-out',prompt:'Outside approval?',onset:1500});
render('empty',()=>activity.useSections(filtered));
assert.deepEqual(Array.from(api.snapshot().waiting,r=>r.thread),['outside']);
assert.deepEqual([...api.snapshot().groups],[]);
const localAlias=[{key:'local:alias'}];
states.set('local:alias','active');metadata.set('local:alias',{thread:'outside',turn:'t-out'});
render('alias',()=>activity.useRows(localAlias,'tasks','project:one'));
assert.deepEqual([...api.snapshot().running],[]);
assert.equal(api.snapshot().waiting.length,1);assert.equal(api.snapshot().waiting[0].prompt,'Outside approval?');
assert.equal(api.snapshot().groups[0].waiting,1);assert.equal(api.snapshot().groups[0].running,0);
live.clear();states.set('local:alias','idle');render('alias',()=>activity.useRows(localAlias,'tasks','project:one'));
render('empty',()=>activity.useSections(filtered));assert.equal(api.snapshot().waiting.length,0);
console.log('PASS unlisted native requests, empty and disconnected hosts, deduplication of optimistic and actual pending rows');
