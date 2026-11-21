const assert=require('node:assert/strict'),path=require('node:path');
const {launchBrowser} = require('./browser.cjs');
(async()=>{
  const browser=await launchBrowser();
  try{
    const page=await browser.newPage();page.setDefaultTimeout(5000);
    const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',c='33333333-3333-4333-8333-333333333333';
    const t='44444444-4444-4444-8444-444444444444',u='55555555-5555-4555-8555-555555555555';
    await page.route('http://localhost/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body><aside id="csc-sidebar-tools"></aside><article></article><footer></footer></body>'}));
    await page.goto('http://localhost/');
    const old=Date.now()-86400000;
    await page.evaluate(({a,b,c,t,u,old})=>{
      const marker=document.querySelector('article');marker.dataset.cscActiveThread=a;marker.textContent='Fixture conversation';
      document.querySelector('footer').dataset.cscChatTools=a;
      localStorage.setItem('codex.mods.project-visit.v1/account/p',String(old));
      window.active={running:[a,b],runningTurns:{[a]:t,[b]:u},groups:[],waiting:[]};
      window.cscGroupActivity={snapshot:()=>active};window.requests=[];
      window.localChatDetails={savedViewData:async()=>({account:'account',projects:{p:'App',q:'Other'},chats:[{id:a,project:'p',title:'First chat'},{id:b,project:'q',title:'Second chat'},{id:c,project:'p',title:'Finished chat'}]}),projectInsights:async input=>{
        requests.push(input);
        if(input.op==='overlap')return {rows:[{worktree:'/repo/app',file:'src/view.js',chats:[{thread:a,title:'First chat',turn:t,date:new Date().toISOString(),action:'Edited'},{thread:b,title:'Second chat',turn:u,date:new Date().toISOString(),action:'Added'}]}],skipped:0};
        if(input.op==='questionTurns')return [{thread:a,turn:t,text:'Which view?'}];
        const date=new Date(old+3000).toISOString(),r={thread:c,title:'Finished chat',turn:u,date,role:'assistant'};
        if(input.project==='q')return {finished:[],questions:[],files:[],latest:[],skipped:0,cursor:null};
        if(!input.cursor)return {finished:[{...r,turn:t}],files:[{...r,turn:t,file:'src/view.js',action:'Added'}],
          questions:window.recordedQuestions||[],latest:[{...r,turn:t,closed:true},...(window.recordedQuestions||[])],skipped:0,cursor:'page-two'};
        return {finished:[{...r,summary:'Updated the view.'}],files:[{...r,file:'src/view.js',action:'Edited'}],questions:[],latest:[{...r,closed:true}],skipped:0,cursor:null};
      }};
      window.addEventListener('csc-resume',e=>window.lastJump=e.detail);
    },{a,b,c,t,u,old});
    await page.addScriptTag({path:path.resolve(__dirname,'..','project-insights.js')});await page.evaluate(()=>installProjectInsights());
    const sidebar=page.locator('#csc-sidebar-tools');await sidebar.getByRole('button',{name:'Shared files · 1'}).click();
    let box=page.getByRole('dialog');await box.getByText('/repo/app',{exact:true}).waitFor();
    await box.getByRole('button',{name:/Second chat/}).click();assert.equal(await page.evaluate(()=>lastJump.thread),b);assert.equal(await page.evaluate(()=>lastJump.turn),u);
    await page.evaluate(a=>{active={running:[],waiting:[{thread:a,groupKeys:['project:p'],kind:'input',since:Date.now()}],groups:[]};window.dispatchEvent(new Event('csc-group-activity'));},a);
    await sidebar.getByRole('button',{name:/Shared files/}).waitFor({state:'hidden'});
    await page.evaluate(()=>cscProjectReview.open('p','App'));box=page.getByRole('dialog');
    await box.getByText('Updated the view.',{exact:false}).waitFor();assert.equal(await box.getByRole('button',{name:/src\/view\.js/}).count(),1);
    await box.getByRole('button',{name:/Which view/}).click();assert.equal(await page.evaluate(()=>lastJump.turn),t);
    await page.evaluate(({a,t})=>{
      window.recordedQuestions=[{thread:a,title:'First chat',turn:t,text:'Which view?',date:new Date().toISOString()}];
      active.snoozed=[{...active.waiting[0],turn:t}];active.waiting=[];window.dispatchEvent(new Event('csc-group-activity'));
    },{a,t});
    await page.evaluate(()=>cscProjectReview.open('p'));
    await page.getByRole('dialog').getByText('No open questions were found.').waitFor();
    await page.evaluate(({a,t})=>{
      active.waiting=['Which theme?','Which accent?'].map((prompt,i)=>({thread:a,turn:t,groupKeys:['project:p'],requestKey:'request-'+i,prompt,since:Date.now()}));
      window.dispatchEvent(new Event('csc-group-activity'));
    },{a,t});
    await page.getByRole('dialog').getByRole('button',{name:/Which accent/}).waitFor();
    await page.getByRole('dialog').getByRole('button',{name:/Which theme/}).click();
    await page.evaluate(()=>cscProjectReview.open('p'));await page.getByRole('dialog').getByRole('button',{name:/src\/view\.js/}).click();assert.equal(await page.evaluate(()=>lastJump.turn),u);
    assert.equal(await page.evaluate(()=>requests.find(r=>r.op==='catchup').since),old);
    await page.evaluate(({b})=>{document.querySelector('article').dataset.cscActiveThread=b;document.querySelector('footer').dataset.cscChatTools=b;},{b});
    await page.waitForFunction(()=>localStorage.getItem('codex.mods.project-visit.v1/account/q')!==null);
    await page.getByRole('button',{name:'Project catch-up',exact:true}).click();
    await page.getByRole('dialog').getByText(/First visit recorded/).waitFor();await page.getByRole('dialog').getByText('No chats finished since your last visit.').waitFor();
    await page.getByRole('button',{name:'Shared files',exact:true}).click();await page.getByText('No active chats have edited the same file in the same Git worktree.').waitFor();
    console.log('PASS live shared-file indicators, chat links, paged project results, visit tracking, unresolved questions and empty views.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
