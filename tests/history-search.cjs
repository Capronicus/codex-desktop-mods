// Exercise the real worker/IPC path on disposable active and archived histories.
const assert=require('node:assert/strict'), fs=require('node:fs/promises'), path=require('node:path'), os=require('node:os');
const zlib=require('node:zlib'), {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
(async()=>{
  const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'desktop-history-')));
  const active=randomUUID(),archive=randomUUID(),parent=randomUUID(),turn=randomUUID(),turn2=randomUUID();
  const external=randomUUID(), date='2026-09-08T12:30:01Z';
  const body=(type,payload)=>JSON.stringify({type,payload,timestamp:date})+'\n';
  const user=text=>body('event_msg',{type:'user_message',message:text});
  const assistant=(text,id)=>body('response_item',{type:'message',role:'assistant',id,content:[{type:'output_text',text}]});
  const file=path.join(home,'sessions','2026','09','08','rollout-test-'+active+'.jsonl');
  const archived=path.join(home,'archived_sessions','rollout-test-'+archive+'.jsonl.zst');
  const needle='Fatal: config/app.ts';
  const saved=process.env.CODEX_HOME;
  try {
    process.env.CODEX_HOME=home;
    await fs.mkdir(path.dirname(file),{recursive:true});await fs.mkdir(path.dirname(archived));
    const db=new DatabaseSync(path.join(home,'state_5.sqlite'));
    db.exec('CREATE TABLE threads (id TEXT, title TEXT, name TEXT, cwd TEXT, archived INTEGER, updated_at INTEGER, project_id TEXT)');
    db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?)').run(active,'Build failure','',path.join(home,'app'),0,1788888801,'p1');
    db.close();
    await fs.writeFile(path.join(home,'.codex-global-state.json'),JSON.stringify({'local-projects':{p1:{name:'My application'}}}));
    const rows=[
      body('session_meta',{id:active,cwd:home,forked_from_id:parent}),
      body('event_msg',{type:'task_started',turn_id:turn}),
      body('response_item',{type:'message',role:'user',content:[{type:'input_text',text:'<environment_context>private-unrelated</environment_context>'}]}),
      user(needle+' broke'),body('event_msg',{type:'item_completed',turn_id:turn,item:{type:'UserMessage',id:'user-one',content:[{type:'text',text:needle+' broke'}]}}),
      body('response_item',{type:'reasoning',content:[{type:'summary_text',text:'private-unrelated'}]}),
      body('response_item',{type:'function_call_output',output:'private-unrelated'}),
      body('response_item',{type:'message',role:'developer',content:[{type:'input_text',text:'private-unrelated'}]}),
      body('event_msg',{type:'item_completed',turn_id:turn,item:{type:'AgentMessage',id:'reply1',content:[{type:'Text',text:needle+' fixed'}]}}),
      assistant(needle+' fixed','reply1')
    ];
    rows.push(user('Check src/native-review\\.ts and preserve `literal\\.code`'));
    for(let i=0;i<33;i++) rows.push(assistant('many pages '+i,'msg-'+i));
    await fs.writeFile(file,rows.join(''));
    await fs.writeFile(archived,zlib.zstdCompressSync(Buffer.from(body('session_meta',{id:archive,cwd:'/project/archive'})+
      body('turn_context',{turn_id:turn2})+assistant(needle+' old','old'))));
    const outside=path.join(home,'unrelated.jsonl');await fs.writeFile(outside,body('turn_context',{turn_id:turn})+user('private-unrelated'));
    if(process.platform!=='win32') await fs.symlink(outside,path.join(path.dirname(archived),'rollout-symlink-'+external+'.jsonl'));
    const handlers=new Map();
    const source=await fs.readFile(path.join(__dirname,'../project-folders.cjs'),'utf8')+'\n'+
      await fs.readFile(path.join(__dirname,'../local-history-search.cjs'),'utf8');
    const object={};
    Function('require','globalThis',source)(m=>m==='electron'?{ipcMain:{handle:(channel,callback)=>handlers.set(channel,callback)}}:require(m),object);
    const handler=handlers.get('local-history:search'), fileHistory=handlers.get('local-history:file');
    const reader=object[Symbol.for('codex.mods.history')];
    assert.equal(await reader.readFork(active),parent);assert.equal(await reader.readFork(archive),null);
    assert.equal((await reader.listThreads()).length,2);
    const data=await reader.readThread(active);assert.equal(data.project,'My application');assert.equal(data.turns[0].messages.length,36);
    const frame={url:'app://-/index.html'}, sender={mainFrame:frame,id:1}, event={sender,senderFrame:frame};
    const all=async(query)=>{let rows=[],cursor=null;do{const page=await handler(event,query,cursor);rows.push(...page.results);cursor=page.cursor;assert.equal(page.skipped,0);}while(cursor);return rows;};
    await assert.rejects(handler({...event,senderFrame:{url:frame.url}},needle));
    await assert.rejects(handler(event,'x'.repeat(241)));
    const hits=await all(needle.toLowerCase());assert.equal(hits.length,3);
    assert.equal(hits.filter(h=>h.title==='Build failure' && h.project==='My application' && h.turn===turn).length,2);
    assert.equal(hits.filter(h=>h.archived && h.turn===turn2).length,1);
    assert(hits.every(h=>h.snippet.includes(needle) && h.date.startsWith('2026-09-08')));
    assert.equal((await all('private-unrelated')).length,0);
    assert.equal((await all('src/native-review.ts')).length,1);
    assert.equal((await all('literal\\.code')).length,1);
    const first=await handler(event,'many pages');assert(first.cursor);assert(first.results.length<=30);
    await assert.rejects(handler({...event,sender:{id:2,mainFrame:frame}},'many pages',first.cursor));
    const many=await all('many pages');assert.equal(many.length,33);assert.equal(new Set(many.map(m=>m.snippet)).size,33);
    // Wait through the short directory-stat snapshot lifetime to discover changed rollouts.
    await fs.appendFile(file,assistant('added while open','new'));await new Promise(resolve=>setTimeout(resolve,3100));
    assert.equal((await all('added while open')).length,1);
    const {execFileSync}=require('node:child_process');
    const firstRoot=path.join(home,'checkout-a'), secondRoot=path.join(home,'checkout-b');
    await fs.mkdir(path.join(firstRoot,'src'),{recursive:true});
    execFileSync('git',['init','-q',firstRoot]);
    execFileSync('git',['-C',firstRoot,'-c','user.name=Fixture','-c','user.email=fixture@localhost','-c','commit.gpgSign=false',
      '-c','core.hooksPath='+home,'commit','--allow-empty','-qm','fixture']);
    execFileSync('git',['-C',firstRoot,'worktree','add','--quiet','--detach',secondRoot]);
    await fs.mkdir(path.join(secondRoot,'src'));
    const db2=new DatabaseSync(path.join(home,'state_5.sqlite'));
    const one=randomUUID(),two=randomUUID(),otherProject=randomUUID(),pending=randomUUID(),finished=randomUUID(),forkId=randomUUID(),laterTurn=randomUUID();
    const addThread=db2.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?)');
    addThread.run(one,'Edit alpha','',firstRoot,0,1788888901,'one');
    addThread.run(two,'Edit beta','',secondRoot,0,1788888901,'one');
    addThread.run(otherProject,'Unrelated same name','',firstRoot,0,1788888901,'two');
    addThread.run(forkId,'Forked','',firstRoot,0,1788888901,'one');db2.close();
    await fs.writeFile(path.join(home,'.codex-global-state.json'),JSON.stringify({'local-projects':{
      one:{name:'Shared display name',rootPaths:[firstRoot,secondRoot]},two:{name:'Shared display name',rootPaths:[]},p1:{name:'My application'}}}));
    const rowsFor=(id,cwd)=>body('session_meta',{id,cwd})+body('event_msg',{type:'task_started',turn_id:finished})+
      user('Refer to src/mention-only.js and read src/edited.js')+
      body('event_msg',{type:'item_completed',thread_id:id,turn_id:finished,item:{type:'FileChange',status:'completed',id:'patch-ok',
        changes:{[path.join(cwd,'src/edited.js')]:{type:'update',unified_diff:'@@',move_path:null},'src/old.js':{type:'update',move_path:'src/new.js'}}}})+
      body('event_msg',{type:'item_completed',thread_id:id,turn_id:finished,item:{type:'FileChange',status:'failed',id:'patch-fail',
        changes:{'src/failed.js':{type:'add',content:'never'}}}})+
      body('event_msg',{type:'patch_apply_end',turn_id:finished,call_id:'legacy-op',success:true,changes:{'src/legacy.js':{type:'delete'}}})+
      body('event_msg',{type:'item_completed',thread_id:id,turn_id:finished,item:{type:'CommandExecution',id:'c',command:'touch src/unverified.js',status:'completed',exit_code:0}})+
      assistant('Done.','done')+body('event_msg',{type:'task_complete',turn_id:finished})+
      body('event_msg',{type:'task_started',turn_id:pending})+
      body('response_item',{type:'function_call',name:'request_user_input',call_id:'question-1',arguments:JSON.stringify({questions:[{question:'Which version?'}]})});
    const save=(id,rows)=>fs.writeFile(path.join(home,'archived_sessions','rollout-proof-'+id+'.jsonl'),rows);
    await Promise.all([save(one,rowsFor(one,firstRoot)),save(two,rowsFor(two,secondRoot)),save(otherProject,rowsFor(otherProject,firstRoot)),
      save(forkId,rowsFor(one,firstRoot).replace(body('session_meta',{id:one,cwd:firstRoot}),body('session_meta',{id:forkId,cwd:firstRoot,forked_from_id:one}))+
        body('event_msg',{type:'task_started',turn_id:laterTurn})+user('Only this is new to my fork.'))]);
    const orphan=randomUUID(), missing=randomUUID();
    await save(orphan,body('session_meta',{id:orphan,cwd:firstRoot,forked_from_id:missing})+
      body('event_msg',{type:'task_started',turn_id:finished})+
      body('event_msg',{type:'patch_apply_end',turn_id:finished,success:true,changes:{'src/inherited-uncertain.js':{type:'add'}}})+
      body('event_msg',{type:'task_started',turn_id:laterTurn})+
      body('event_msg',{type:'item_completed',thread_id:orphan,turn_id:laterTurn,item:{type:'FileChange',status:'completed',id:'own',changes:{'src/orphan-own.js':{type:'add'}}}}));
    // Interleave edits from an archived compressed chat and a completed active
    // chat. An identical filename in a sibling directory is a different file.
    const timeline=randomUUID(),archivedTimeline=randomUUID(),expected=[];
    const historyDb=new DatabaseSync(path.join(home,'state_5.sqlite'));
    const register=historyDb.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?)');
    register.run(timeline,'Editor A','',firstRoot,0,1900000000,'one');
    register.run(archivedTimeline,'Editor B','',firstRoot,1,1900000001,'two');
    historyDb.close();
    for(const [parity,id] of [timeline,archivedTimeline].entries()) {
      let content=body('session_meta',{id,cwd:firstRoot});
      for(let i=parity;i<34;i+=2){
        const tid=randomUUID(), timestamp=new Date(Date.UTC(2026,9,10,12,i)).toISOString();
        expected.unshift({turn:tid,thread:id,date:timestamp});
        content+=body('turn_context',{turn_id:tid,cwd:path.join(firstRoot,'src')})+
          JSON.stringify({type:'event_msg',timestamp,payload:{type:'item_completed',thread_id:id,turn_id:tid,
            item:{type:'FileChange',id:'file-'+i,status:'completed',changes:{'Timeline.js':{type:'update'},'other/Timeline.js':{type:'add'}}}}})+'\n'+
          body('event_msg',{type:'task_complete',turn_id:tid});
      }
      if(parity)await fs.writeFile(path.join(path.dirname(archived),'rollout-index-'+id+'.jsonl.zst'),zlib.zstdCompressSync(Buffer.from(content)));
      else await fs.writeFile(path.join(path.dirname(file),'rollout-index-'+id+'.jsonl'),content);
    }
    expected.sort((a,b)=>b.date.localeCompare(a.date));
    await new Promise(r=>setTimeout(r,3100));
    const filtered=async(q,filters)=>{let out=[],cursor=null;do{const p=await handler(event,q,cursor,filters);out.push(...p.results);cursor=p.cursor;}while(cursor);return out;};
    const results=await filtered('src/edited.js',{mode:'edited',projectOnly:true,thread:one});
    assert(results.some(r=>r.thread===one && r.worktree===firstRoot && r.file==='src/edited.js' && r.match==='edited'));
    assert(results.some(r=>r.thread===two && r.worktree===secondRoot));assert(!results.some(r=>r.thread===otherProject));
    assert((await filtered('src/mention-only.js',{mode:'mentioned'})).length>0);
    for(const file of ['src/mention-only.js','src/failed.js','src/unverified.js'])
      assert.equal((await filtered(file,{mode:'edited'})).length,0,file);
    assert((await filtered('legacy.js',{mode:'edited'})).some(r=>r.snippet.startsWith('Deleted')));
    const collect=async opts=>{let cursor=null,rows=[];do{const p=await reader.evidence({...opts,cursor});rows.push(...p.threads);cursor=p.cursor;}while(cursor);return rows;};
    assert.equal((await filtered('inherited-uncertain.js',{mode:'edited'})).length,0);
    assert.equal((await filtered('orphan-own.js',{mode:'edited'})).length,1);
    assert.deepEqual((await collect({threads:[orphan]}))[0].turns.map(t=>t.turn),[laterTurn]);
    const scope=await collect({project:'one'});
    const doc=scope.find(r=>r.thread===one), fork=scope.find(r=>r.thread===forkId);
    assert(!scope.some(r=>r.thread===otherProject));assert.deepEqual(fork.turns.map(t=>t.turn),[laterTurn]);
    assert.equal(doc.turns[0].completedAt,new Date(date).toISOString());assert.equal(doc.turns[1].needsInput,true);assert.equal(doc.turns[1].question.text,'Which version?');
    assert.deepEqual(doc.turns[0].actions.filter(a=>a.kind==='edit').map(a=>a.file).sort(),['src/edited.js','src/legacy.js','src/new.js','src/old.js']);
    const current=await collect({threads:[one],since:'2026-10-01T00:00:00Z'});
    assert.deepEqual(current[0].turns.map(t=>t.turn),[pending]);
    const tail=await collect({threads:[one],latest:true});assert.deepEqual(tail[0].turns.map(t=>t.turn),[pending]);
    const across=await collect({threads:[two,otherProject]});assert.deepEqual(across.map(d=>d.thread).sort(),[two,otherProject].sort());
    const records=async opts=>{
      const rows=[];let page,cursor=null;
      do{page=await fileHistory(event,{...opts,cursor});assert.equal(page.skipped,0);rows.push(...page.rows);cursor=page.cursor;}while(cursor);
      return {...page,rows};
    };
    const request={thread:timeline,turn:expected.find(r=>r.thread===timeline).turn,path:'Timeline.js:3:4'};
    const timelineResult=await records(request);
    assert.equal(timelineResult.worktree,firstRoot);assert.equal(timelineResult.file,'src/Timeline.js');
    assert.deepEqual(timelineResult.rows.map(({thread,turn,date})=>({thread,turn,date})),expected);
    assert(timelineResult.rows.every(r=>r.title===(r.thread===timeline?'Editor A':'Editor B') && r.archived===(r.thread===archivedTimeline)));
    const changedCase={...request,path:path.join(firstRoot,'src','TIMELINE.JS')};
    if(process.platform==='win32')changedCase.path=changedCase.path.toUpperCase();
    assert.equal((await records(changedCase)).rows.length,process.platform==='win32'?34:0);
    const abs=require('node:url').pathToFileURL(path.join(firstRoot,'src','edited.js')).href;
    const scoped=await records({thread:one,path:abs+'#L3'});
    assert.deepEqual(scoped.rows.map(r=>r.thread).sort(),[one,otherProject].sort());
    assert(scoped.rows.every(r=>r.turn===finished && r.label==='Edited src/edited.js'));
    assert.deepEqual((await records({thread:two,path:'src/edited.js'})).rows.map(r=>r.thread),[two]);
    for(const name of ['failed','unverified','mention-only'])assert.equal((await records({thread:one,path:'src/'+name+'.js'})).rows.length,0);
    assert.equal((await records({thread:one,path:'src/inherited-uncertain.js'})).rows.length,0);
    assert.equal((await records({thread:one,path:'https://example.org/src/edited.js:12'})).worktree,null);
    assert.equal((await records({thread:one,path:'src/legacy.js'})).rows[0].label,'Deleted src/legacy.js');
    await assert.rejects(fileHistory({...event,senderFrame:{url:frame.url}},request));
    await assert.rejects(fileHistory(event,{thread:'bad',path:'src/file.js'}));
    const firstFile=await fileHistory(event,request);assert(firstFile.cursor);
    await assert.rejects(fileHistory({...event,sender:{id:2,mainFrame:frame}},{...request,cursor:firstFile.cursor}));
    console.log('PASS exact file history across linked worktrees, nested turn folders, current and archived chats, global time order, paging, provenance and turn links.');
    console.log('PASS project-scoped edit and mention search, successful native and legacy edits, worktree isolation, lifecycle, waiting and fork deduplication.');
    console.log('PASS history search IPC, compressed and active histories, user-visible records, metadata, pages, and updates');
  }finally{if(saved===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=saved;await fs.rm(home,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
