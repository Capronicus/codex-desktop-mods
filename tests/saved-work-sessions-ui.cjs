const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {randomUUID}=require('node:crypto'),{launchBrowser}=require('./browser.cjs');
(async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'work-session-browser-')),previous=process.env.CODEX_HOME;process.env.CODEX_HOME=home;
  const docs=['Implementation','Review','Testing'].map(title=>({title,thread:randomUUID(),date:new Date().toISOString(),turns:[0,1].map(i=>({turn:randomUUID(),messages:[{role:'assistant',text:title+' result '+i}]}))}));
  const store=new Map(docs.map(d=>[d.thread,d])),globals={};globals[Symbol.for('codex.mods.history')]={listThreads:async()=>[...store.values()],readThread:async id=>store.get(id)};
  let handler,close,browser;
  try{
    Function('require','globalThis',fs.readFileSync(path.join(__dirname,'../saved-work-sessions.cjs'),'utf8'))(m=>m==='electron'?{ipcMain:{handle:(n,fn)=>{handler=fn;}},app:{once:(n,cb)=>{close=cb;}}}:require(m),globals);
    const frame={url:'app://-/index.html'},event={sender:{mainFrame:frame},senderFrame:frame};
    browser=await launchBrowser();const page=await browser.newPage();page.setDefaultTimeout(5000);
    await page.exposeFunction('sessionsIPC',payload=>handler(event,payload));
    await page.route('http://localhost/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>input[type=checkbox]{appearance:none;width:0;height:0}</style><body><aside id="csc-sidebar-tools"></aside><main style="width:350px;height:260px;overflow:auto" data-app-action-timeline-scroll></main></body>'}));
    await page.goto('http://localhost/');
    await page.evaluate(docs=>{
      window.localChatDetails={workSessions:payload=>sessionsIPC(payload),openChat:id=>window.showChat(id)};window.jumps=[];
      window.showChat=id=>{const doc=docs.find(d=>d.thread===id),main=document.querySelector('main'),pane=document.createElement('article');pane.dataset.cscActiveThread=id;
        for(const [i,turn] of doc.turns.entries()){
          const row=document.createElement('section');row.style.height='150px';row.dataset.turnKey=turn.turn;
          const marker=document.createElement('small');marker.dataset.cscOriginThread=id;marker.dataset.cscReplyRole='turn';marker.dataset.cscReplyTurn=turn.turn;
          const reply=document.createElement('button');reply.textContent=turn.messages[0].text;reply.dataset.responseAnnotationTarget='item-'+i;
          row.append(marker,reply);pane.append(row);
        }
        main.replaceChildren(pane);main.scrollTop=0;
      };
      window.addEventListener('csc-resume',e=>{jumps.push(e.detail);showChat(e.detail.thread);});showChat(docs[0].thread);
    },docs);
    await page.addScriptTag({path:path.join(__dirname,'../saved-work-sessions.js')});await page.evaluate(()=>installSavedWorkSessions());
    for(const [i,doc] of docs.entries()){
      await page.evaluate(id=>showChat(id),doc.thread);await page.getByRole('button',{name:doc.title+' result '+(i===1?0:1)}).click();
    }
    const open=()=>page.evaluate(()=>window.dispatchEvent(new Event('csc-work-sessions')));
    await open();await page.getByRole('button',{name:'New session'}).click();const dialog=page.getByRole('dialog');
    await dialog.getByLabel('Session name').fill('Release prep');await dialog.getByLabel('Implementation',{exact:true}).check();await dialog.getByLabel('Review',{exact:true}).check();
    await dialog.getByRole('button',{name:'Save session'}).click();await dialog.getByRole('button',{name:'Open session'}).click();
    await page.waitForFunction(()=>jumps.length===1);const initial=await page.evaluate(()=>jumps.at(-1));assert.deepEqual([initial.thread,initial.turn,initial.role],[docs[2].thread,docs[2].turns[1].turn,'assistant']);
    const strip=page.locator('.csc-work-strip');await strip.getByRole('button',{name:'Implementation',exact:true}).click();
    await page.waitForFunction(()=>jumps.length===2);assert.equal((await page.evaluate(()=>jumps.at(-1))).turn,docs[0].turns[1].turn);
    await strip.getByRole('button',{name:'Review',exact:true}).click();await page.waitForFunction(()=>jumps.length===3);
    assert.equal((await page.evaluate(()=>jumps.at(-1))).item,'item-0');assert.equal((await page.evaluate(()=>jumps.at(-1))).turn,docs[1].turns[0].turn);
    await strip.getByRole('button',{name:'Close session'}).click();const {scope,sessions}=await handler(event,{op:'list'});
    store.get(docs[1].thread).archived=true;store.delete(docs[0].thread);
    await open();await dialog.getByRole('button',{name:'Open session'}).click();await page.waitForFunction(()=>jumps.length===4);
    assert.equal((await page.evaluate(()=>jumps.at(-1))).thread,docs[2].thread);
    assert(await strip.getByRole('button',{name:/Implementation.*Unavailable/s}).isDisabled());
    await strip.getByRole('button',{name:/Review.*Archived/s}).click();await dialog.getByText('Review result 0',{exact:true}).waitFor();
    const saved=await handler(event,{op:'get',id:sessions[0].id,scope});assert.equal(saved.members.find(m=>m.thread===docs[0].thread).turn,docs[0].turns[1].turn);
    console.log('PASS named session UI captured inactive inspected messages, restored the last active member and exact per-chat turns, and handled archived and missing chats.');
  }finally{await browser?.close();close?.();if(previous===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=previous;fs.rmSync(home,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
