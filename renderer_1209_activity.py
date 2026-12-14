"""Activity ordering and pending requests for the 26.1209 native sidebar."""
from renderer_updates import swap

METRICS = '448563.1b7af03fb0.js'
SIDEBAR = '925098.579bf446a9.js'
LINKED = '30084.4465d3da80.js'
CHUNKS = {METRICS, SIDEBAR, LINKED}

# The host projection emits every cached conversation, including background chats.
# Look up the richer per-thread projection only for these chats or rendered groups.
NATIVE = """
let cscActivityInstance;
n.d(t,{cscActivity:()=>cscGetActivity});
function cscGetActivity(){
  if(cscActivityInstance)return cscActivityInstance;
  const hostStatuses=f.A4(G.u,()=>[],(host,{scope,set})=>
    n("bBSc").j(scope,host,(client,id,listener)=>client.rpc.subscribe({type:"host",key:{hostId:id},field:"threadStatuses",listener}),set,()=>set([])));
  const liveChats=f.un(G.u,({get})=>{
    const chats=new Map(),hosts=new Set([H.fI,m.iwv,...(get(U.oX)||[])]);
    for(const hostId of hosts){
      if(!hostId)continue;
      for(const status of get(hostStatuses,hostId)||[]){
        const thread=status?.conversationId;
        if(typeof thread!=="string"||!thread)continue;
        const key=z.z3(V.A(get,thread,hostId));
        chats.set(key,{thread,hostId,title:status.title||"",at:status.updatedAt||0});
      }
    }
    return chats;
  },{isEqual:a()});
  return cscActivityInstance=createSidebarActivity(n("AApV"),f,G.u,{
    cloudStatuses:()=>n("lA88").yI,
    liveChats:get=>get(liveChats),
    local(get,key,id,source){
      let state=get(eZ,key);
      const cached=source||get(liveChats).get(key),thread=cached?.thread||e6(get,id)||id,at=get(eH,key)||0;
      if(!cached&&state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const ref=ec(get,thread,id),hostId=cached?.hostId||tt(get,ref,get(ep,ref)?.summary);
      const pending=get(D.Z,{conversationId:thread,hostId});
      if(pending?.kind==="input"||pending?.kind==="approval")state=pending.kind;
      else if(state==="input"||state==="approval")state="idle";
      if(state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const data=get(A.ok,{hostId,threadId:thread}),title=data?.summary?.title||"",turn=data?.latestTurnId||null;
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
        return swap(text, 'else l=Y[15];let eR=null;',
                    'else l=Y[15];l=cscActivity().useRows(l,"mixed","project:"+ec,em==="sidebar");let eR=null;')
    if name == SIDEBAR:
        header = 'xefq:(function(e,t,n){'
        text = swap(text, header, header + 'const cscActivity=()=>n("r6TF").cscActivity();')
        text = swap(text, 'let tj=y,tA=(0,c._U)(lq.vs,tj),',
                    'let tj=y,tA=cscActivity().useSections((0,c._U)(lq.vs,tj)),')
        text = swap(text, 'let N=(0,c.Ul)(t);_[2]!==N?(n=(0,um.xs)(N),',
                    'let N=cscActivity().useRows((0,c.Ul)(t),"projectTasks",T);_[2]!==N?(n=(0,um.xs)(N),')
        return swap(text, 'else m=_[18];let E=C?null:u.emptyState;',
                    'else m=_[18];m=cscActivity().useRows(m,"mixed","project:"+o);let E=C?null:u.emptyState;')
    raise ValueError('Unknown activity renderer ' + name)
