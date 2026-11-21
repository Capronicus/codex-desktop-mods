"""Activity ordering and pending requests for the reviewed native sidebar."""
from renderer_updates import swap

METRICS = '911644.729bde0037.js'
SIDEBAR = '881612.1334f4e5b6.js'
LINKED = '175259.3a81dd9db4.js'
CHUNKS = {METRICS, SIDEBAR, LINKED}

# The host projection emits every cached conversation, including background chats.
# Look up the richer per-thread projection only for these chats or rendered groups.
NATIVE = """
let cscActivityInstance;
n.d(t,{cscActivity:()=>cscGetActivity});
function cscGetActivity(){
  if(cscActivityInstance)return cscActivityInstance;
  const hostStatuses=u.A4(O.u,()=>[],(host,{scope,set})=>
    n("bBSc").jf(scope,host,(client,id,listener)=>client.rpc.subscribe({type:"host",key:{hostId:id},field:"threadStatuses",listener}),set,()=>set([])));
  const liveChats=u.un(O.u,({get})=>{
    const chats=new Map(),hosts=new Set([N.fI,d.iwv,...(get(P.oX)||[])]);
    for(const hostId of hosts){
      if(!hostId)continue;
      for(const status of get(hostStatuses,hostId)||[]){
        const thread=status?.conversationId;
        if(typeof thread!=="string"||!thread)continue;
        const key=F.z3(G.A(get,thread,hostId));
        chats.set(key,{thread,hostId,title:status.title||"",at:status.updatedAt||0});
      }
    }
    return chats;
  },{isEqual:i()});
  return cscActivityInstance=createSidebarActivity(n("zd8w"),u,O.u,{
    cloudStatuses:()=>n("lA88").yI,
    liveChats:get=>get(liveChats),
    local(get,key,id,source){
      let state=get(eU,key);
      const cached=source||get(liveChats).get(key),thread=cached?.thread||eW(get,id)||id,at=get(eb,key)||0;
      if(!cached&&state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const ref=et(get,thread,id),hostId=cached?.hostId||eX(get,ref,get(en,ref)?.summary);
      const pending=get(A.Z,{conversationId:thread,hostId});
      if(pending?.kind==="input"||pending?.kind==="approval")state=pending.kind;
      else if(state==="input"||state==="approval")state="idle";
      if(state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const data=get(p.ok,{hostId,threadId:thread}),title=data?.summary?.title||"",turn=data?.latestTurnId||null;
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
        return swap(text, 'else o=et[14];let eT=null;',
                    'else o=et[14];o=cscActivity().useRows(o,"mixed","project:"+eg,eI==="sidebar");let eT=null;')
    if name == SIDEBAR:
        text = swap(text, 'let tx=C,ty=(0,c._U)(eH.vs,tx),',
                    'let tx=C,ty=s4.cscActivity().useSections((0,c._U)(eH.vs,tx)),')
        text = swap(text, 'H=(0,e$.s1)({tasks:W,order:z}),V=new Map(',
                    'H=eY.cscActivity().useRows((0,e$.s1)({tasks:W,order:z}),"tasks",K),V=new Map(')
        return swap(text, 'y[17]=m):m=y[17];let w=j?null:u.emptyState;',
                    'y[17]=m):m=y[17];m=s4.cscActivity().useRows(m,"mixed","project:"+s);let w=j?null:u.emptyState;')
    raise ValueError('Unknown activity renderer ' + name)
