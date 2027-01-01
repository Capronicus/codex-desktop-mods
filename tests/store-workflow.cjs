// Runs against the real Electron renderer and app server, with fresh fixture chats.
const assert = require('node:assert/strict');
const {chromium} = require('./browser.cjs');

async function verifyWorkflow(endpoint, projectName) {
  const browser = await chromium.connectOverCDP(endpoint);
  const page = browser.contexts().flatMap(context=>context.pages()).find(p=>p.url().startsWith('app://-/index.html'));
  try {
    assert.ok(page,'Store renderer is available');
    page.setDefaultTimeout(25000);
    await page.bringToFront();
    const composer = page.locator('[contenteditable=true][role=textbox],.ProseMirror[contenteditable=true]').filter({visible:true}).last();
    const create = page.getByRole('button',{name:'Start new chat in '+projectName,exact:true});
    async function start(prompt) {
      // The stock sidebar keeps this hover action mounted beside its project.
      await create.evaluate(button=>button.click());
      await composer.fill(prompt);
      await composer.press('Enter');
    }
    async function active() {
      const row=page.locator('[data-csc-chat-key][data-app-action-sidebar-thread-active=true]').first();
      const key=await row.getAttribute('data-csc-chat-key');
      assert.match(key,/^local:[a-f0-9-]{36}$/i);
      return key.slice(6);
    }
    const views=page.locator('#csc-saved-views');
    async function savedAction(name) {
      if (!await views.evaluate(node=>node.open)) await views.locator('summary').click();
      await views.getByRole('button',{name,exact:true}).click();
    }
    const title='Which fruit should the release test use?';
    const question=page.getByText(title,{exact:true}).filter({visible:true}).last();
    await start('Ask the store fixture question');
    await question.waitFor();
    const waiting=await active();
    await page.waitForFunction(id=>window.cscGroupActivity?.snapshot().waiting.some(w=>w.thread===id && w.kind==='input'),waiting);
    const next=page.getByRole('button',{name:'Next chat needing me (1)',exact:true});
    await next.waitFor();
    console.log('Native app-server user question reached the waiting queue.');

    await savedAction('Project catch-up…');
    const summary=page.getByRole('dialog',{name:'Project catch-up'});
    await summary.getByRole('heading',{name:'Open questions'}).waitFor();
    assert.equal(await summary.getByLabel('Project',{exact:true}).locator('option:checked').textContent(), projectName);
    await summary.getByRole('button',{name:'Close',exact:true}).click();
    await start('Complete the store project report');
    const completed=page.locator('[data-turn-key]').filter({hasText:'Project release report completed.'}).last();
    await completed.locator('[data-local-chat-detail="assistant"]').filter({hasText:'50 tokens this turn'}).waitFor();
    const finished=await active(),finishTurn=await completed.locator('[data-csc-reply-turn]').first().getAttribute('data-csc-reply-turn');
    assert.notEqual(finished,waiting);
    assert.match(finishTurn,/^[a-f0-9-]{36}$/i);
    await page.waitForFunction(id=>!window.cscGroupActivity.snapshot().running.includes(id),finished);
    const inbox=page.locator('#csc-inbox');
    await page.locator('#csc-project-inbox-open').click();
    await inbox.getByRole('button',{name:'Needs my input',exact:true}).click();
    await inbox.locator('.inbox-link').filter({hasText:title}).waitFor();
    await inbox.getByRole('button',{name:'Finished since last visit'}).click();
    const report=inbox.locator('.inbox-link').filter({hasText:/Project release report completed/i});
    try{
      await report.waitFor();
    }catch(error){
      // Distinguish missing catalogue entries, a reset visit clock and late transcript writes.
      // Only report metadata for the two disposable fixture threads.
      const evidence=await page.evaluate(async ids=>{
        const api=window.localChatDetails,live=window.cscGroupActivity.snapshot();
        const data=await api.savedViewData({inbox:true});
        const history=await api.projectInsights({op:'finished',threads:ids,refresh:true});
        return {now:Date.now(),chats:ids.map(id=>{
          const chat=data.chats.find(c=>c.id===id),project=chat?.project;
          const owner=live.groups.find(g=>g.key.startsWith('project:') && g.members?.includes(id));
          return {id,found:!!chat,project,owner:owner?.key,updated:chat?.updated,
            since:window.cscProjectReview.visitStart(data.account,project),
            stored:localStorage.getItem('codex.mods.project-visit.v1/'+data.account+'/'+project),
            running:live.running.includes(id),waiting:live.waiting.some(w=>w.thread===id),
            completed:history.rows.find(row=>row.thread===id)?.date};
        }),skipped:history.skipped};
      },[waiting,finished]);
      console.error('Inbox fixture evidence:',JSON.stringify(evidence));
      throw error;
    }
    const choice=inbox.locator('.inbox-row input[type=checkbox]').first();
    await choice.check();
    await inbox.getByRole('button',{name:'Review move…'}).click();
    await inbox.getByRole('button',{name:'Choose destination…'}).waitFor();
    await inbox.getByRole('button',{name:'Back',exact:true}).click();
    assert.ok(await choice.isChecked());
    if(process.env.INBOX_SCREENSHOT)await inbox.screenshot({path:process.env.INBOX_SCREENSHOT});
    await inbox.getByRole('button',{name:'Close',exact:true}).click();
    const clean=views.getByLabel('Hide chats already shown above');
    if(!await views.evaluate(n=>n.open))await views.locator('summary').click();
    if(process.platform==='linux'){
      const recent=id=>page.locator('[data-sidebar-project-container-id="chats"] [data-csc-chat-key="local:'+id+'"]');
      await recent(finished).waitFor();
      await clean.check();
      await recent(finished).waitFor({state:'hidden'});
      assert.ok(await recent(waiting).isVisible());
      await clean.uncheck();
      await recent(finished).waitFor();
    }
    console.log('PASS project inbox with a pending question and a completed chat.');
    await savedAction('Manage waiting requests…');
    const manager=page.getByRole('dialog',{name:'Waiting requests'});
    await manager.getByRole('button',{name:'Snooze',exact:true}).click();
    await manager.getByRole('heading',{name:'Snoozed',exact:true}).waitFor();
    await page.waitForFunction(id=>!window.cscGroupActivity.snapshot().waiting.some(w=>w.thread===id),waiting);
    await manager.getByRole('button',{name:'Wake now',exact:true}).click();
    await manager.getByRole('heading',{name:'Waiting',exact:true}).waitFor();
    await manager.getByRole('button',{name:'Done',exact:true}).click();
    await next.click();
    await question.waitFor();
    assert.equal(await active(),waiting);
    console.log('Snooze, Wake now and Next navigated from a different chat to its unresolved native question.');

    await page.evaluate(()=>window.addEventListener('csc-resume',e=>{window.lastStoreJump=e.detail;}));
    await savedAction('Project catch-up…');
    const questions=summary.locator('section').filter({has:page.getByRole('heading',{name:'Open questions'})});
    const done=summary.locator('section').filter({has:page.getByRole('heading',{name:'Finished chats'})});
    await questions.getByRole('button',{name:new RegExp(title.slice(0,-1))}).waitFor();
    await done.getByRole('button',{name:/Project release report completed/i}).click();
    await page.waitForFunction(id=>[...document.querySelectorAll('[data-csc-active-thread]')].some(n=>n.dataset.cscActiveThread===id&&n.getClientRects().length),finished);
    assert.deepEqual(await page.evaluate(()=>[window.lastStoreJump.thread,window.lastStoreJump.turn]),[finished,finishTurn]);
    console.log('Project catch-up displayed the completed chat and unresolved question and opened the exact completed turn.');
    await next.click();await question.waitFor();
    await page.locator('button').filter({hasText:'Cedar apple',visible:true}).first().click();
    const submit=page.getByRole('button',{name:/^(Submit|Send|Continue|Confirm|Next)( answer| response| answers)?$/i}).filter({visible:true}).last();
    if(await submit.count())await submit.click();
    await page.waitForFunction(id=>!window.cscGroupActivity.snapshot().waiting.some(w=>w.thread===id),waiting);
    console.log('Answering the native question cleared it from the waiting queue.');
  } catch (error) {
    // Only fixture content is present in the disposable release-test profile.
    const status=await page?.evaluate(()=>({dialog:document.querySelector('dialog[open]')?.innerText?.slice(0,1600),
      waiting:window.cscGroupActivity?.snapshot().waiting.map(w=>[w.kind,w.prompt]),
      controls:[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length && b.innerText?.trim()).slice(-12).map(b=>b.innerText.slice(0,100)),
      active:document.querySelector('[data-app-action-sidebar-thread-active=true]')?.dataset.cscChatKey})).catch(()=>null);
    console.error('Native workflow state',status);
    throw error;
  } finally {
    await browser.close();
  }
}
module.exports = {verifyWorkflow};
if(require.main===module)verifyWorkflow(process.argv[2],process.argv[3]).catch(e=>{console.error(e);process.exitCode=1;});
