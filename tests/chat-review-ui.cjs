const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('/usr/lib/chatgpt/resources/cua_node/lib/node_modules/playwright-core');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
  try {
    const page=await browser.newPage();page.setDefaultTimeout(4000);
    const thread='01a1aa55-1234-7000-8000-000000000001', other='01a1aa55-1234-7000-8000-000000000002';
    const turn='01a1aa55-1234-7000-8000-000000000011';
    // Provide a trustworthy origin for the browser's randomUUID and BroadcastChannel.
    await page.route('http://localhost/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
    await page.goto('http://localhost/');
    await page.evaluate(({thread,other,turn})=>{
      const notes=[], scope='fixture';
      localStorage.clear();
      const text={turn,prompt:'Review the patch',reply:'Updated src/view.css',files:['src/view.css'],fileCount:1};
      const notePage=()=>({scope,rows:notes,active:notes.filter(n=>!n.done).length,next:null});
      window.localChatDetails={reviewChat:async ({op,...input})=>{
        if(op==='family')return {matches:[{thread:other,relation:'Parent',title:'Original chat'}],next:null};
        if(op==='compare')return {left:{thread,count:1,shared:text,turns:[text]},right:{thread:other,count:0,shared:text,turns:[]},next:24};
        if(op==='usage')return {count:1,total:950,unmeasured:1,next:null,rows:[{turn,prompt:'Largest prompt',tokens:950,parts:{input:900,cached:600,output:50,reasoning:10}}]};
        if(op==='turns')return {rows:[{turn,prompt:'Review the patch'}],next:null};
        if(op==='add')notes.unshift({...input,done:0});
        if(op==='done')notes.find(n=>n.id===input.id).done=Number(input.done);
        return notePage();
      }};
      const bar=document.createElement('div');bar.dataset.cscChatTools=thread;document.body.append(bar);
      window.addEventListener('csc-resume',e=>window.lastJump=e.detail);
    },{thread,other,turn});
    await page.addScriptTag({path:path.resolve(__dirname,'..','chat-review-tools.js')});
    await page.evaluate(()=>installChatReviewTools());
    await page.getByRole('button',{name:'Chat review'}).click();
    await page.getByLabel('Note',{exact:true}).fill('Resume with the stylesheet.');
    await page.getByRole('button',{name:'Save next step'}).click();
    await page.getByRole('dialog').getByText('Resume with the stylesheet.').waitFor();
    await page.getByRole('button',{name:'Close',exact:true}).click();
    const bar=page.locator('[data-csc-chat-tools]');
    await bar.getByText('Next step · Resume with the stylesheet.').waitFor();
    await bar.getByRole('button',{name:'Jump',exact:true}).click();
    assert.equal(await page.evaluate(()=>lastJump.turn),turn);
    await bar.getByRole('button',{name:'Mark done'}).click();
    await bar.locator('.csc-note-strip').waitFor({state:'hidden'});
    await bar.getByRole('button',{name:'Chat review'}).click();
    await page.getByRole('button',{name:'Token usage'}).click();
    await page.getByText('900 input · 600 cached input · 50 output · 10 reasoning output').waitFor();
    await page.getByRole('button',{name:'Branches'}).click();
    await page.getByText('Last shared turn').waitFor();
    await page.getByText('Files mentioned · src/view.css').waitFor();
    await page.getByRole('button',{name:'Jump to shared turn'}).click();
    assert.equal(await page.evaluate(()=>lastJump.thread),thread);
    console.log('PASS review dialog, anchored note, composer resume and completion, ranked usage and branch comparisons.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
