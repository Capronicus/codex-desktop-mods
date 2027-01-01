// Real indexing, Git worktree resolution and project IPC against disposable chat histories.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto'),{DatabaseSync}=require('node:sqlite'),{execFileSync}=require('node:child_process');
(async()=>{
  const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'project-insights-')));
  const saved=process.env.CODEX_HOME,base=Date.parse('2026-11-20T12:00:00Z'),offset=n=>new Date(base+n*1000).toISOString();
  const ids=Array.from({length:7},randomUUID),turns=Array.from({length:8},randomUUID);
  const [a,b,c,d,e,f,g]=ids;
  const frame={url:'app://-/index.html'},event={senderFrame:frame,sender:{mainFrame:frame}},handlers=new Map(),globals={};
  function rec(n,type,payload){return JSON.stringify({timestamp:offset(n),type,payload})+'\n';}
  const start=(t,n)=>rec(n,'event_msg',{type:'task_started',turn_id:t});
  const write=(file,n,success=true)=>rec(n,'event_msg',{type:'patch_apply_end',call_id:randomUUID(),success,changes:{[file]:{type:'update'}}});
  const done=(t,n)=>rec(n,'event_msg',{type:'task_complete',turn_id:t});
  try{
    process.env.CODEX_HOME=home;
    const checkout=path.join(home,'checkout'),separate=path.join(home,'other');
    for(const repo of [checkout,separate]){await fs.mkdir(repo);execFileSync('git',['-C',repo,'init','--quiet']);}
    const dir=path.join(home,'sessions','2026','11','20');await fs.mkdir(dir,{recursive:true});
    await fs.writeFile(path.join(home,'.codex-global-state.json'),JSON.stringify({'local-projects':{p:{name:'App',rootPaths:[checkout]},q:{name:'Other',rootPaths:[separate]}}}));
    const db=new DatabaseSync(path.join(home,'state_5.sqlite'));db.exec('CREATE TABLE threads(id TEXT,title TEXT,cwd TEXT,project_id TEXT,updated_at INTEGER,archived INTEGER)');
    const create=async(id,title,project,contents)=>{
      const repo=project==='p'?checkout:separate;
      db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,0)').run(id,title,repo,project,Math.floor(base/1000));
      await fs.writeFile(path.join(dir,'rollout-project-'+id+'.jsonl'),rec(0,'session_meta',{id,cwd:repo})+contents);
    };
    await create(a,'First','p',start(turns[0],1)+write('src/file.js',5));
    await create(b,'Second','p',start(turns[1],1)+write('src/file.js',6));
    await create(c,'Other checkout','q',start(turns[2],1)+write('src/file.js',7));
    await create(d,'Finished','p',start(turns[3],1)+write('src/file.js',8)+write('failed.js',9,false)+done(turns[3],12));
    // New desktop builds can leave threads.project_id null for folder-owned chats.
    db.prepare('UPDATE threads SET project_id=NULL WHERE id=?').run(d);
    await create(e,'Restarted','p',start(turns[4],1)+write('src/file.js',8)+done(turns[4],10)+start(turns[5],11));
    await create(f,'Question','p',start(turns[6],1)+rec(3,'response_item',{type:'function_call',name:'request_user_input',call_id:'req',arguments:JSON.stringify({questions:[{question:'Which shade?'}]})}));
    await create(g,'Mention only','p',start(turns[7],1)+rec(2,'event_msg',{type:'user_message',message:'See src/file.js'}));db.close();
    for(const name of ['project-folders.cjs','local-history-search.cjs','project-insights.cjs']){
      const src=await fs.readFile(path.join(__dirname,'..',name),'utf8');
      Function('require','globalThis',src)(m=>m==='electron'?{ipcMain:{handle:(ch,fn)=>handlers.set(ch,fn)}}:require(m),globals);
    }
    const handler=handlers.get('local-project:insights'),call=data=>handler(event,data);
    const result=await call({op:'overlap',active:ids.map(thread=>({thread}))});
    assert.equal(result.rows.length,1);assert.equal(result.rows[0].file,'src/file.js');assert.equal(result.rows[0].worktree,checkout);
    assert.deepEqual(result.rows[0].chats.map(r=>r.thread),[a,b]);assert.deepEqual(result.rows[0].chats.map(r=>r.turn),[turns[0],turns[1]]);
    assert.deepEqual((await call({op:'overlap',active:[{thread:a,turn:randomUUID()},{thread:b}]})).rows,[]);
    const fresh=randomUUID(),freshTurn=randomUUID();
    await fs.writeFile(path.join(dir,'rollout-project-'+fresh+'.jsonl'),
      rec(0,'session_meta',{id:fresh,cwd:checkout})+start(freshTurn,1)+done(freshTurn,6));
    const inbox=await call({op:'finished',threads:[fresh,d,e,f],refresh:true});
    assert.deepEqual(inbox.rows.map(r=>r.thread).sort(),[d,fresh].sort());
    assert.equal(inbox.rows.find(r=>r.thread===fresh).turn,freshTurn);
    await assert.rejects(call({op:'finished',threads:Array(129).fill(d)}));
    const rows={finished:[],files:[],questions:[]};let cursor=null;
    do{const r=await call({op:'catchup',project:'p',since:base+7500,until:base+60000,cursor});
      for(const k of Object.keys(rows))rows[k].push(...r[k]);cursor=r.cursor;
    }while(cursor);
    assert.deepEqual(rows.finished.map(r=>r.thread),[d]);assert(rows.files.every(r=>r.file==='src/file.js'));
    assert.equal(rows.files.length,2);assert.equal(rows.questions[0].text,'Which shade?');assert.equal(rows.questions[0].turn,turns[6]);
    assert.deepEqual((await call({op:'questionTurns',threads:[d,f]})).map(r=>r.turn),[turns[6]]);
    await assert.rejects(handler({...event,senderFrame:{url:frame.url}},{op:'overlap',active:[]}));
    console.log('PASS project catch-up, open questions, turn links and same-worktree current-turn overlaps using real local histories.');
  }finally{if(saved===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=saved;await fs.rm(home,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
