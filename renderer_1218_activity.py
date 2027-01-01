"""Activity ordering and pending requests for the 26.1218 native sidebar."""
from renderer_1218_rows import sidebar_binding
from renderer_updates import swap

METRICS = '509236.83f99fbcdc.js'
SIDEBAR = '116919.ac21b963d0.js'
LINKED = '652773.d341e6b571.js'
CHUNKS = {METRICS, SIDEBAR, LINKED}

# The host projection emits every cached conversation, including background chats.
# Look up the richer per-thread projection only for these chats or rendered groups.
NATIVE = """
let cscActivityInstance;
n.d(t,{cscActivity:()=>cscGetActivity});
function cscGetActivity(){
  if(cscActivityInstance)return cscActivityInstance;
  const hostStatuses=f.A(j.u,()=>[],(host,{scope,set})=>
    n("LXNn").j(scope,host,(client,id,listener)=>client.rpc.subscribe({type:"host",key:{hostId:id},field:"threadStatuses",listener}),set,()=>set([])));
  const liveChats=f.u(j.u,({get})=>{
    const chats=new Map(),hosts=new Set([F.f,m.nV,...(get(U.o)||[])]);
    for(const hostId of hosts){
      if(!hostId)continue;
      for(const status of get(hostStatuses,hostId)||[]){
        const thread=status?.conversationId;
        if(typeof thread!=="string"||!thread)continue;
        const key=Q.z(Y.A(get,thread,hostId));
        chats.set(key,{thread,hostId,title:status.title||"",at:status.updatedAt||0});
      }
    }
    return chats;
  },{isEqual:a()});
  return cscActivityInstance=createSidebarActivity(n("PsLZ"),{i1:f.i,_U:f._},j.u,{
    cloudStatuses:()=>n("U6Ib").y,
    liveChats:get=>get(liveChats),
    local(get,key,id,source){
      let state=get(e2,key);
      const cached=source||get(liveChats).get(key),thread=cached?.thread||tn(get,id)||id,at=ez(get,key)||0;
      if(!cached&&state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const ref=eh(get,thread,id),hostId=cached?.hostId||tu(get,ref,get(ef,ref)?.summary);
      const pending=get(N.Z,{conversationId:thread,hostId});
      if(pending?.kind==="input"||pending?.kind==="approval")state=pending.kind;
      else if(state==="input"||state==="approval")state="idle";
      if(state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const data=get(E.o,{hostId,threadId:thread}),title=data?.summary?.title||"",turn=data?.latestTurnId||null;
      if(state==="active")return {state,at,thread,hostId,title,turn};
      const classifyMcp=params=>{
        const form=params&&n("Fwfl").$(params);
        if(!form)return null;
        return ["formElicitation","openaiForm","legacyOpenAIForm"].includes(form.kind)?"input":"approval";
      };
      return {state,at,thread,hostId,title,...cscRequestDetails(pending,data?.requests,state,turn,classifyMcp)};
    }
  });
}
"""


def patch(name, text, source, pet_assets):
    if name == METRICS:
        header = 'OLp1:(function(e,t,n){'
        support = (source / 'sidebar-activity.js').read_text(encoding='utf-8')
        text = swap(text, header, header + support + NATIVE)
        # The projection hook moved out of the sidebar into the shared chunk.
        start = 'PVhA:(function(e,t,n){'
        text = swap(text, start, start + 'const cscActivity=()=>n("OLp1").cscActivity();')
        return swap(text, 'let tp=ej,th=a._(el.O,tp),',
                    'let tp=ej,th=cscActivity().useSections(a._(el.O,tp)),')
    if name == LINKED:
        start = 'PFP2:(function(e,t,n){'
        text = swap(text, start, start + 'const cscActivity=()=>n("OLp1").cscActivity();')
        return swap(text, 'else S=en[17];let eN=S,eE=null;',
                    'else S=en[17];let eN=cscActivity().useRows(S,"mixed","project:"+ep,eT),eE=null;')
    if name == SIDEBAR:
        header = sidebar_binding(text)[0]
        text = swap(text, header, header + 'const cscActivity=()=>n("OLp1").cscActivity();')
        text = swap(text, 'let N=c.y(t);w[2]!==N?(n=dr.x(N),',
                    'let N=cscActivity().useRows(c.y(t),"projectTasks",O);w[2]!==N?(n=dr.x(N),')
        return swap(text, 'else y=C[25],b=C[26];C[27]!==y',
                    'else y=C[25],b=C[26];b=cscActivity().useRows(b,"mixed","project:"+u);C[27]!==y')
    raise ValueError('Unknown activity renderer ' + name)
