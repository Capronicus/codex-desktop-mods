const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto');
async function run(){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'codex-saved-sessions-')),previous=process.env.CODEX_HOME;process.env.CODEX_HOME=home;
  const frame={url:'app://-/index.html'},event={senderFrame:frame,sender:{mainFrame:frame}};
  const a=randomUUID(),b=randomUUID(),ta=randomUUID(),tb=randomUUID(),otherTurn=randomUUID(),id=randomUUID();
  const docs=new Map([[a,{thread:a,title:'Implementation',turns:[{turn:ta,messages:[{role:'assistant',text:'Implemented the route'}]}]}],
    [b,{thread:b,title:'Review',turns:[{turn:tb,messages:[{role:'user',text:'Review the route'}]}]}]]);
  const scopeValue={};scopeValue[Symbol.for('codex.mods.history')]={listThreads:async()=>[...docs.values()],readThread:async id=>docs.get(id)};
  let handler,close;
  function install(){Function('require','globalThis',fs.readFileSync(path.join(__dirname,'../saved-work-sessions.cjs'),'utf8'))(m=>m==='electron'?{
    app:{once:(name,cb)=>{close=cb;}},ipcMain:{handle:(name,cb)=>{assert.equal(name,'local-work:sessions');handler=cb;}}}:require(m),scopeValue);}
  try{
    install();const {scope}=await handler(event,{op:'list'}),call=input=>handler(event,{scope,...input});
    const at=Date.now()-500;
    const inspect=(thread,turn,role,time)=>call({op:'inspect',position:{thread,turn,role,item:null,at:time}});
    await inspect(a,ta,'assistant',at);await inspect(a,otherTurn,'user',at-50);await inspect(b,tb,'user',at);
    const save={op:'save',name:'Release prep',id,revision:0,threads:[a,b],selected:b};await call(save);
    await assert.rejects(call(save),/another window/);await inspect(a,otherTurn,'assistant',at+400);
    close();install();const restored=await call({op:'get',id});assert.equal(restored.name,'Release prep');assert.equal(restored.selected,b);
    assert.deepEqual(restored.members.map(r=>[r.thread,r.turn,r.role,r.state]),[[a,ta,'assistant','available'],[b,tb,'user','available']]);
    await call({op:'open',id,thread:a});assert.equal((await call({op:'get',id})).selected,a);
    await call({op:'select',id,thread:b});assert.equal((await call({op:'get',id})).selected,b);
    docs.get(b).archived=true;const archived=await call({op:'open',id,thread:b});assert.equal(archived.state,'archived');assert.equal(archived.passage,'Review the route');
    docs.get(a).turns=[];assert.equal((await call({op:'open',id,thread:a})).positionMissing,true);
    docs.delete(a);assert.equal((await call({op:'open',id,thread:a})).state,'missing');
    await assert.rejects(call({op:'save',name:'Invalid',id:randomUUID(),revision:0,threads:[randomUUID()],selected:a}));
    await assert.rejects(handler({...event,senderFrame:{}},{op:'list'}));
    fs.writeFileSync(path.join(home,'auth.json'),JSON.stringify({tokens:{account_id:'other'}}));assert.equal((await handler(event,{op:'list'})).sessions.length,0);await assert.rejects(call({op:'get',id}),/account changed/);
    fs.unlinkSync(path.join(home,'auth.json'));await call({op:'remove',id,revision:1});assert.equal((await call({op:'list'})).sessions.length,0);
    console.log('PASS account-scoped named work sessions, inactive turn snapshots, persisted active member, archived/missing states and concurrent updates.');
  }finally{close?.();if(previous===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=previous;fs.rmSync(home,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
