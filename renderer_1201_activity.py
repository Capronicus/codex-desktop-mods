"""Activity ordering and pending requests for the 26.1201 native sidebar."""
from renderer_updates import swap

METRICS = '710843.7bdff36723.js'
SIDEBAR = '938697.90e1a83b6b.js'
LINKED = '358928.96a46114dd.js'
CHUNKS = {METRICS, SIDEBAR, LINKED}

# The host projection emits every cached conversation, including background chats.
# Look up the richer per-thread projection only for these chats or rendered groups.
NATIVE = """
let cscActivityInstance;
n.d(t,{cscActivity:()=>cscGetActivity});
function cscGetActivity(){
  if(cscActivityInstance)return cscActivityInstance;
  const hostStatuses=u.A4(R.u,()=>[],(host,{scope,set})=>
    n("bBSc").j(scope,host,(client,id,listener)=>client.rpc.subscribe({type:"host",key:{hostId:id},field:"threadStatuses",listener}),set,()=>set([])));
  const liveChats=u.un(R.u,({get})=>{
    const chats=new Map(),hosts=new Set([k.fI,d.iwv,...(get(O.oX)||[])]);
    for(const hostId of hosts){
      if(!hostId)continue;
      for(const status of get(hostStatuses,hostId)||[]){
        const thread=status?.conversationId;
        if(typeof thread!=="string"||!thread)continue;
        const key=H.z3(F.A(get,thread,hostId));
        chats.set(key,{thread,hostId,title:status.title||"",at:status.updatedAt||0});
      }
    }
    return chats;
  },{isEqual:i()});
  return cscActivityInstance=createSidebarActivity(n("zd8w"),u,R.u,{
    cloudStatuses:()=>n("lA88").yI,
    liveChats:get=>get(liveChats),
    local(get,key,id,source){
      let state=get(eF,key);
      const cached=source||get(liveChats).get(key),thread=cached?.thread||eV(get,id)||id,at=get(eP,key)||0;
      if(!cached&&state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const ref=en(get,thread,id),hostId=cached?.hostId||eX(get,ref,get(er,ref)?.summary);
      const pending=get(S.Z,{conversationId:thread,hostId});
      if(pending?.kind==="input"||pending?.kind==="approval")state=pending.kind;
      else if(state==="input"||state==="approval")state="idle";
      if(state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const data=get(f.ok,{hostId,threadId:thread}),title=data?.summary?.title||"",turn=data?.latestTurnId||null;
      if(state==="active")return {state,at,thread,hostId,title,turn};
      const classifyMcp=params=>{
        const form=params&&n("aYPm").$(params);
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
        header = 'r6TF:(function(e,t,n){'
        support = (source / 'sidebar-activity.js').read_text(encoding='utf-8')
        return swap(text, header, header + support + NATIVE)
    if name == LINKED:
        start = 'cBjz:(function(e,t,n){'
        text = swap(text, start, start + 'const cscActivity=()=>n("r6TF").cscActivity();')
        return swap(text, 'else a=et[14];let eL=null;',
                    'else a=et[14];a=cscActivity().useRows(a,"mixed","project:"+ep,eb==="sidebar");let eL=null;')
    if name == SIDEBAR:
        for header in ('gxri:(function(e,t,n){', 'NvPv:(function(e,t,n){'):
            text = swap(text, header, header + 'const cscActivity=()=>n("r6TF").cscActivity();')
        text = swap(text, 'let tA=_,tj=(0,c._U)(l$.vs,tA),',
                    'let tA=_,tj=cscActivity().useSections((0,c._U)(l$.vs,tA)),')
        text = swap(text, 'W=(0,eQ.s1)({tasks:z,order:q}),H=new Map(',
                    'W=cscActivity().useRows((0,eQ.s1)({tasks:z,order:q}),"tasks","project:"+A.projectId),H=new Map(')
        return swap(text, 'b[17]=m):m=b[17];let w=E?null:u.emptyState;',
                    'b[17]=m):m=b[17];m=cscActivity().useRows(m,"mixed","project:"+o);let w=E?null:u.emptyState;')
    raise ValueError('Unknown activity renderer ' + name)
