"""Activity ordering and pending requests for the 26.1215 native sidebar."""
from renderer_1215_rows import sidebar_header
from renderer_updates import swap

METRICS = '749749.1f4c123a04.js'
SIDEBAR = '542412.5cddeb7b56.js'
LINKED = '948336.1647b88045.js'
CHUNKS = {METRICS, SIDEBAR, LINKED}

# The host projection emits every cached conversation, including background chats.
# Look up the richer per-thread projection only for these chats or rendered groups.
NATIVE = """
let cscActivityInstance;
n.d(t,{cscActivity:()=>cscGetActivity});
function cscGetActivity(){
  if(cscActivityInstance)return cscActivityInstance;
  const hostStatuses=f.A(G.u,()=>[],(host,{scope,set})=>
    n("bBSc").j(scope,host,(client,id,listener)=>client.rpc.subscribe({type:"host",key:{hostId:id},field:"threadStatuses",listener}),set,()=>set([])));
  const liveChats=f.u(G.u,({get})=>{
    const chats=new Map(),hosts=new Set([H.f,m.nV,...(get(U.o)||[])]);
    for(const hostId of hosts){
      if(!hostId)continue;
      for(const status of get(hostStatuses,hostId)||[]){
        const thread=status?.conversationId;
        if(typeof thread!=="string"||!thread)continue;
        const key=X.z(z.A(get,thread,hostId));
        chats.set(key,{thread,hostId,title:status.title||"",at:status.updatedAt||0});
      }
    }
    return chats;
  },{isEqual:a()});
  return cscActivityInstance=createSidebarActivity(n("PsLZ"),{i1:f.i,_U:f._},G.u,{
    cloudStatuses:()=>n("lA88").y,
    liveChats:get=>get(liveChats),
    local(get,key,id,source){
      let state=get(e2,key);
      const cached=source||get(liveChats).get(key),thread=cached?.thread||tt(get,id)||id,at=eY(get,key)||0;
      if(!cached&&state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const ref=eh(get,thread,id),hostId=cached?.hostId||tl(get,ref,get(ef,ref)?.summary);
      const pending=get(x.Z,{conversationId:thread,hostId});
      if(pending?.kind==="input"||pending?.kind==="approval")state=pending.kind;
      else if(state==="input"||state==="approval")state="idle";
      if(state!=="input"&&state!=="approval"&&state!=="active")return {state,at,thread};
      const data=get(T.o,{hostId,threadId:thread}),title=data?.summary?.title||"",turn=data?.latestTurnId||null;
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
        return swap(text, 'else p=en[17];let eE=p,e_=null;',
                    'else p=en[17];let eE=cscActivity().useRows(p,"mixed","project:"+em,eT),e_=null;')
    if name == SIDEBAR:
        header = sidebar_header(text)
        text = swap(text, header, header + 'const cscActivity=()=>n("r6TF").cscActivity();')
        text = swap(text, 'let ej=K,eA=o._(iw.O,ej),',
                    'let ej=K,eA=cscActivity().useSections(o._(iw.O,ej)),')
        text = swap(text, 'let L=o.y(t);S[2]!==L?(n=cA.x(L),',
                    'let L=cscActivity().useRows(o.y(t),"projectTasks",R);S[2]!==L?(n=cA.x(L),')
        return swap(text, 'else y=E[25],b=E[26];E[30]!==y',
                    'else y=E[25],b=E[26];b=cscActivity().useRows(b,"mixed","project:"+u);E[30]!==y')
    raise ValueError('Unknown activity renderer ' + name)
