// Exercises the same main-process modules used by the patched desktop.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {EventEmitter} = require('node:events');
const {zstdCompressSync} = require('node:zlib');
const {randomUUID} = require('node:crypto');
(async () => {
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'codex-review-test-'));
  const app=new EventEmitter(), handlers = new Map();
  try {
    const ids=Array.from({length:10},()=>randomUUID());
    const [parent, child, sibling, unrelated, first, second, third, noteId] = ids;
    const archive=path.join(home,'archived_sessions');
    await fs.mkdir(archive);
    const line=(type,payload)=>JSON.stringify({type,payload,timestamp:'2026-11-20T10:00:00Z'})+'\n';
    const metadata=(id,ancestor)=>line('session_meta',{id,forked_from_id:ancestor});
    const turn=(id,prompt,reply,usage)=>line('event_msg',{type:'task_started',turn_id:id})+
      line('event_msg',{type:'user_message',message:prompt})+line('event_msg',{type:'agent_message',message:reply})+
      (usage ? line('token_usage_record',{turn_id:id,turn_token_usage:usage,thread_token_usage:usage}) : '')+
      line('event_msg',{type:'task_complete',turn_id:id});
    const common=turn(first,'Shared prompt','Shared reply',{total_tokens:20,input_tokens:16,output_tokens:4});
    const alt=turn(second,'Read src/foo.ts','Update [the test](<test files/hello.spec.js>).',
      {total_tokens:50,input_tokens:36,cached_input_tokens:4,output_tokens:14,reasoning_output_tokens:5});
    const divergent=turn(third,'Open README.md','Updated `src/card.css`.',null);
    const save=async (id,body,packed=false)=>fs.writeFile(path.join(archive,'rollout-test-'+id+'.jsonl'+(packed?'.zst':'')),
      packed?zstdCompressSync(Buffer.from(body)):body);
    await Promise.all([save(parent,metadata(parent)+common+alt),save(child,metadata(child,parent)+common+divergent,true),
      save(sibling,metadata(sibling,parent)+common),save(unrelated,metadata(unrelated)+common)]);
    const root=path.resolve(__dirname,'..');
    const frame={url:'app://-/index.html'}, event={senderFrame:frame,sender:{mainFrame:frame}};
    const load=id=>id==='electron'?{ipcMain:{handle:(key,value)=>handlers.set(key,value)},app}:require(id);
    const scope = {};
    const modules=['project-folders.cjs','chat-details-main.cjs','local-history-search.cjs','chat-review-tools.cjs'];
    async function init(which) {
      for (const name of which) new Function('require','process','globalThis',await fs.readFile(path.join(root,name),'utf8'))(load,{env:{CODEX_HOME:home}},scope);
    }
    await init(modules);
    const call=(op,thread,more={})=>handlers.get('local-chat-review:request')(event,{op,thread,...more});
    const relatives=await call('family',child);
    assert.deepEqual(relatives.matches.map(r=>r.relation).sort(),['Parent','Sibling']);
    assert.deepEqual((await call('family',parent)).matches.filter(r=>r.relation==='Child').map(r=>r.thread).sort(),[child,sibling].sort());
    const data=await call('compare',child,{other:parent});
    assert.equal(data.left.shared.turn,first);
    assert.deepEqual(data.left.turns[0].files,['README.md','src/card.css']);
    assert.deepEqual(data.right.turns[0].files,['src/foo.ts','test files/hello.spec.js']);
    assert.equal(data.left.turns[0].reply,'Updated `src/card.css`.');
    assert.equal((await call('compare',child,{other:sibling})).right.count,0);
    await assert.rejects(call('compare',child,{other:unrelated}),/parent, child or sibling/);
    // Repeated prompts with fresh IDs on both sides are separate turns.
    const reader=scope[Symbol.for('codex.mods.history')], realRead=reader.readThread;
    try {
      const inherited={turn:first,messages:[{role:'user',text:'start',date:'2026-11-01T12:00:00Z'}]};
      const repeated=(turn,date)=>({turn,messages:[{role:'user',text:'try again',date}]});
      reader.readThread = async thread => ({thread,fork:thread===child?parent:null,turns:[
        inherited,thread===child?repeated(third,'2026-11-02T12:00:00Z'):repeated(second,'2026-11-03T12:00:00Z'),
        {turn:null,messages:[{role:'user',text:'unanchored'}]}
      ]});
      assert.equal((await call('compare',child,{other:parent})).left.shared.turn,first);
    } finally {reader.readThread=realRead;}
    const usage=await call('usage',parent);
    assert.equal(usage.total,70);assert.deepEqual(usage.rows.map(r=>r.turn),[second,first]);
    assert.deepEqual(usage.rows[0].parts,{input:36,cached:4,output:14,reasoning:5});
    const zUsage=await call('usage',child);
    assert.equal(zUsage.total,20);assert.equal(zUsage.unmeasured,1);
    const {scope:account}=await call('notes',child);
    const newNote={scope:account,id:noteId,turn:third,role:'assistant',body:'Check the new style.'};
    await Promise.all([call('add',child,newNote),call('add',child,newNote)]);
    assert.equal((await call('notes',child)).active,1);
    app.emit('will-quit');await init(['chat-review-tools.cjs']);
    assert.equal((await call('notes',child)).rows[0].body,newNote.body);
    assert.equal((await call('done',child,{scope:account,id:noteId,done:true})).active,0);
    assert.equal((await call('done',child,{scope:account,id:noteId,done:false})).active,1);
    await fs.writeFile(path.join(home,'auth.json'),JSON.stringify({tokens:{account_id:'second-account'}}));
    assert.equal((await call('notes',child)).rows.length,0);
    await assert.rejects(call('add',child,newNote),/account changed/);
    await assert.rejects(handlers.get('local-chat-review:request')({...event,senderFrame:{url:'app://-/index.html'}},{op:'notes',thread:child}),/local chat/);
    console.log('PASS parent, child and sibling comparison; shared turn, divergent messages and paths; compressed history; ranked token components; persistent, retry-safe and account-isolated next steps.');
  } finally {app.emit('will-quit');await fs.rm(home,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
