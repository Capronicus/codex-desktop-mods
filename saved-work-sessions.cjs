// Named local chat sets and immutable snapshots of their inspected turns.
;(() => {
  const {ipcMain,app}=require('electron');
  const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
  const home=path.resolve(process.env.CODEX_HOME || path.join(require('node:os').homedir(),'.codex'));
  const uuid=id=>typeof id==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
  const history=()=>globalThis[Symbol.for('codex.mods.history')];
  let connection;
  function scope(){
    let account='';
    try{account=JSON.parse(fs.readFileSync(path.join(home,'auth.json'),'utf8')).tokens?.account_id || '';}
    catch(e){if(e.code!=='ENOENT')throw Error('The desktop account could not be read.');}
    return crypto.createHash('sha256').update(account).digest('hex');
  }
  function db(){
    if(connection)return connection;
    const dir=path.join(home,'desktop-mods');fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const database=new (require('node:sqlite').DatabaseSync)(path.join(dir,'work-sessions.sqlite'));
    try{
      database.exec(`PRAGMA busy_timeout=3000;
        CREATE TABLE IF NOT EXISTS work_sessions(account TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,
          selected TEXT NOT NULL,members TEXT NOT NULL,revision INTEGER NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(account,id));
        CREATE TABLE IF NOT EXISTS inspected_turns(account TEXT NOT NULL,thread TEXT NOT NULL,turn TEXT NOT NULL,
          role TEXT NOT NULL,item TEXT,at INTEGER NOT NULL,PRIMARY KEY(account,thread));`);
      connection=database;return database;
    }catch(e){database.close();throw e;}
  }
  app?.once('will-quit',()=>{connection?.close();connection=null;});
  function positions(account){
    return db().prepare('SELECT thread,turn,role,item,at FROM inspected_turns WHERE account=? ORDER BY at DESC').all(account);
  }
  function session(account,id){
    if(!uuid(id))throw Error('Choose a saved session.');
    const row=db().prepare('SELECT id,name,selected,members,revision,updated FROM work_sessions WHERE account=? AND id=?').get(account,id);
    if(!row)throw Error('This saved session has been removed.');
    return {...row,members:JSON.parse(row.members)};
  }
  function list(account){
    const rows=db().prepare('SELECT id,name,selected,json_array_length(members) AS count,updated FROM work_sessions WHERE account=? ORDER BY updated DESC,id').all(account);
    return {scope:account,sessions:rows};
  }
  async function catalogue(){
    const entries=await history().listThreads();
    return new Map(entries.map(r=>[r.thread,{thread:r.thread,title:r.title||'',project:r.project||'',date:r.date,archived:!!r.archived}]));
  }
  function describe(member,record){
    return {...member,title:record?.title||member.title||'Untitled chat',state:record?(record.archived?'archived':'available'):'missing'};
  }
  async function handle(event,input){
    if(!event.senderFrame || event.senderFrame!==event.sender.mainFrame ||
      !/^app:\/\/-\/(?:index|detached-window)\.html(?:[?#]|$)/.test(event.senderFrame.url))throw Error('Unavailable desktop session.');
    const account=scope();
    if(input?.op==='list')return list(account);
    if(input?.scope!==account)throw Error('The desktop account changed. Reopen Saved work sessions.');
    if(input.op==='inspect'){
      const row=input.position;
      if(!uuid(row?.thread)||!uuid(row.turn)||!['assistant','user'].includes(row.role)||
         !(row.item==null || typeof row.item==='string' && row.item.length<=180)||!Number.isSafeInteger(row.at)||row.at<0)throw Error('Invalid reading position.');
      db().prepare(`INSERT INTO inspected_turns VALUES(?,?,?,?,?,?) ON CONFLICT(account,thread) DO UPDATE SET
        turn=excluded.turn,role=excluded.role,item=excluded.item,at=excluded.at WHERE excluded.at>=inspected_turns.at`)
        .run(account,row.thread,row.turn,row.role,row.item||null,Math.min(row.at,Date.now()));
      return;
    }
    if(input.op==='choices'){
      const records=await catalogue(),seen=positions(account),saved=new Map(seen.map(r=>[r.thread,r]));
      return {rows:[...records.values()].filter(r=>!r.archived).map(r=>({...r,inspected:saved.get(r.thread)?.at||null}))
        .sort((a,b)=>(b.inspected||0)-(a.inspected||0)||(Date.parse(b.date)||0)-(Date.parse(a.date)||0))};
    }
    if(input.op==='save'){
      if(!uuid(input.id)||typeof input.name!=='string'||!input.name.trim()||input.name.trim().length>100 ||
        !Array.isArray(input.threads)||!input.threads.length||!input.threads.every(uuid) ||
        new Set(input.threads).size!==input.threads.length||!input.threads.includes(input.selected))throw Error('Name the session and choose at least one chat.');
      const records=await catalogue();
      // Refresh the account after asynchronous metadata discovery, before the write.
      if(scope()!==account)throw Error('The desktop account changed. Reopen Saved work sessions.');
      const conn=db();conn.exec('BEGIN IMMEDIATE');
      try{
        const previous=conn.prepare('SELECT revision,members FROM work_sessions WHERE account=? AND id=?').get(account,input.id);
        if((previous?.revision??0)!==input.revision)throw Error('This session changed in another window. Reopen it before saving.');
        const inspected=new Map(positions(account).map(p=>[p.thread,p]));
        const old=new Map(JSON.parse(previous?.members||'[]').map(m=>[m.thread,m]));
        const members=input.threads.map(thread=>{
          const record=records.get(thread),prior=old.get(thread);
          if(!record&&!prior)throw Error('A selected chat is no longer available. Refresh the list.');
          const pos=inspected.get(thread)||prior;
          return {thread,title:record?.title||prior?.title||'Untitled chat',turn:pos?.turn||null,role:pos?.role||'user',item:pos?.item||null};
        });
        conn.prepare(`INSERT INTO work_sessions VALUES(?,?,?,?,?,?,?) ON CONFLICT(account,id) DO UPDATE SET
          name=excluded.name,selected=excluded.selected,members=excluded.members,revision=excluded.revision,updated=excluded.updated`)
          .run(account,input.id,input.name.trim(),input.selected,JSON.stringify(members),input.revision+1,Date.now());
        conn.exec('COMMIT');return {id:input.id};
      }catch(e){conn.exec('ROLLBACK');throw e;}
    }
    const saved=session(account,input.id);
    if(input.op==='get'){
      const records=await catalogue();return {...saved,members:saved.members.map(m=>describe(m,records.get(m.thread)))};
    }
    if(input.op==='remove'){
      if(saved.revision!==input.revision)throw Error('This session changed in another window. Reopen it before removing.');
      const change=db().prepare('DELETE FROM work_sessions WHERE account=? AND id=? AND revision=?').run(account,saved.id,input.revision);
      if(!change.changes)throw Error('This session changed in another window. Reopen it before removing.');return;
    }
    const member=saved.members.find(m=>m.thread===input.thread);
    if(!member)throw Error('Choose a chat in this session.');
    if(input.op==='select'){
      db().prepare('UPDATE work_sessions SET selected=? WHERE account=? AND id=? AND revision=?').run(member.thread,account,saved.id,saved.revision);
      return;
    }
    if(input.op!=='open')throw Error('Choose a chat in this session.');
    const records=await catalogue(), result=describe(member,records.get(member.thread));
    if(result.state==='missing')return result;
    const doc=member.turn?await history().readThread(member.thread):null;
    if(scope()!==account)throw Error('The desktop account changed. Reopen Saved work sessions.');
    const target=doc?.turns.find(t=>t.turn===member.turn);
    if(member.turn && !target)result.positionMissing=true;
    if(result.state==='archived'){
      result.passage=target?.messages.filter(m=>m.role===member.role).map(m=>m.text).join('\n\n').slice(0,4000)||'';
      return result;
    }
    db().prepare('UPDATE work_sessions SET selected=? WHERE account=? AND id=? AND revision=?').run(member.thread,account,saved.id,saved.revision);
    return result;
  }
  ipcMain.handle('local-work:sessions',handle);
})();
