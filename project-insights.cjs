// Project summaries use recorded turn outcomes and completed file edits from local history.
;(() => {
  const {ipcMain}=require('electron');
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const valid=value=>typeof value==='string' && uuid.test(value);
  const stamp=value=>typeof value==='number'?value:Date.parse(value);
  const history=()=>globalThis[Symbol.for('codex.mods.history')];
  function latestTurn(doc) {return doc.turns.at(-1);}
  function link(doc,turn) {
    return {thread:doc.thread,title:doc.title||'Untitled chat',turn:turn?.turn||null,role:turn?.reply?'assistant':'user'};
  }
  function catchupPage(page,since,until) {
    const finished=[],files=[],questions=[],latest=[];
    const recent=date=>stamp(date)>since && stamp(date)<=until;
    for(const doc of page.threads){
      const tail=latestTurn(doc);
      if(!tail)continue;
      if(valid(tail.turn))latest.push({...link(doc,tail),closed:!!tail.closedAt});
      if(valid(tail.turn) && tail.completedAt && recent(tail.completedAt))
        finished.push({...link(doc,tail),date:tail.completedAt,summary:tail.reply||tail.prompt||''});
      if(valid(tail.turn) && tail.needsInput && !tail.closedAt){
        const q=tail.question;
        questions.push({...link(doc,tail),role:'assistant',item:q?.item||null,date:q?.date||tail.date,text:q?.text||'Waiting for input'});
      }
      const changes=new Map();
      for(const turn of doc.turns){
        if(!valid(turn.turn))continue;
        for(const edit of turn.actions||[]){
          if(edit.kind!=='edit'||!edit.file||!recent(edit.date))continue;
          const key=JSON.stringify([edit.worktree??null,edit.file]);
          const prior=changes.get(key);
          if(!prior || stamp(edit.date)>=stamp(prior.date))changes.set(key,{...link(doc,turn),date:edit.date,file:edit.file,
            worktree:edit.worktree||null,action:edit.action||'Edited'});
        }
      }
      files.push(...changes.values());
    }
    return {finished,files,questions,latest,cursor:page.cursor??null,skipped:page.skipped||0};
  }
  async function overlaps(active){
    const states=new Map(active.map(row=>[row.thread,row])), byFile=new Map();
    let skipped=0;
    const ids=[...states.keys()];
    for(let index=0;index<ids.length;index+=48){
      const tails=new Map();
      let cursor=null;
      do{
        const page=await history().evidence({threads:ids.slice(index,index+48),latest:true,cursor});
        skipped+=Number(page.skipped)||0;
        for(const doc of page.threads){
          const tail=latestTurn(doc);
          if(tail)tails.set(doc.thread,{title:doc.title,thread:doc.thread,tail});
        }
        cursor=page.cursor;
      }while(cursor);
      for(const doc of tails.values()){
        const state=states.get(doc.thread),tail=doc.tail;
        // The active turn can start before its first write is flushed. An older
        // closed turn (or a different native turn ID) cannot establish a collision.
        if(!state || !valid(tail.turn) || tail.closedAt || tail.completedAt ||
           (state.turn && tail.turn!==state.turn) || (!state.turn && tail.status!=='running'))continue;
        for(const edit of tail.actions||[]){
          if(edit.kind!=='edit' || !edit.worktree || !edit.file)continue;
          const key=JSON.stringify([edit.worktree,edit.file]);
          if(!byFile.has(key))byFile.set(key,{worktree:edit.worktree,file:edit.file,members:new Map()});
          const group=byFile.get(key),previous=group.members.get(doc.thread);
          if(!previous || stamp(edit.date)>=stamp(previous.date))group.members.set(doc.thread,{...link(doc,tail),date:edit.date,action:edit.action||'Edited'});
        }
      }
    }
    const rows=[...byFile.values()].filter(group=>group.members.size>1).map(group=>({worktree:group.worktree,file:group.file,
      chats:[...group.members.values()].sort((a,b)=>a.title.localeCompare(b.title)||a.thread.localeCompare(b.thread))}));
    return {rows:rows.sort((a,b)=>a.file.localeCompare(b.file)||a.worktree.localeCompare(b.worktree)),skipped};
  }
  async function questionTurns(threads){
    const rows=[];
    let cursor=null;
    do{
      const page=await history().evidence({threads,latest:true,cursor});
      for(const doc of page.threads){
        const tail=latestTurn(doc);
        if(tail && valid(tail.turn) && !tail.closedAt && (tail.question || tail.status==='running'))
          rows.push({thread:doc.thread,turn:tail.turn,item:tail.question?.item||null,text:tail.question?.text||null,question:!!tail.question});
      }
      cursor=page.cursor;
    }while(cursor);
    return rows;
  }
  ipcMain.handle('local-project:insights',async (event,input)=>{
    if(!event.senderFrame || event.senderFrame!==event.sender.mainFrame ||
       !/^app:\/\/-\/(?:index|detached-window)\.html(?:[?#]|$)/.test(event.senderFrame.url))throw Error('Unavailable project view.');
    if(input?.op==='finished' && Array.isArray(input.threads) && input.threads.length>0 &&
       input.threads.length<=128 && input.threads.every(valid)){
      const page=await history().evidence({threads:input.threads,latest:true,refresh:input.refresh===true,cursor:input.cursor??null});
      const rows=[];
      for(const doc of page.threads){
        const tail=latestTurn(doc);
        if(valid(tail?.turn) && tail.completedAt && !tail.needsInput)
          rows.push({...link(doc,tail),date:tail.completedAt,summary:String(tail.reply||tail.prompt||'').slice(0,200)});
      }
      return {rows,skipped:page.skipped||0,cursor:page.cursor??null};
    }
    if(input?.op==='questionTurns' && Array.isArray(input.threads) && input.threads.length<=32 && input.threads.every(valid))
      return questionTurns(input.threads);
    if(input?.op==='overlap' && Array.isArray(input.active) && input.active.length<=4096 &&
       input.active.every(row=>valid(row?.thread) && (row.turn==null || valid(row.turn))))return overlaps(input.active);
    if(input?.op==='catchup' && typeof input.project==='string' && /^[\w.@:-]{1,256}$/.test(input.project) &&
       Number.isSafeInteger(input.since) && input.since>=0 && Number.isSafeInteger(input.until) && input.until>=input.since &&
       !Number.isNaN(new Date(input.until).valueOf())){
      const page=await history().evidence({project:input.project,since:new Date(input.since).toISOString(),until:new Date(input.until).toISOString(),cursor:input.cursor??null});
      return catchupPage(page,input.since,input.until);
    }
    throw Error('Invalid project view.');
  });
})();
