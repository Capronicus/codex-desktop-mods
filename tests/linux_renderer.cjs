// Run with xvfb-run -a node tests/linux_renderer.cjs /path/to/staged/ChatGPT.
// This creates only disposable profiles and uses a loopback model, with no account credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {chromium} = require('./browser.cjs');
const {startModel} = require('./store-offline-model.cjs');
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));

async function main() {
  assert.equal(process.platform,'linux');
  const exe=path.resolve(process.argv[2]);
  assert.ok(fs.existsSync(exe),'Pass the staged patched desktop executable');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'codex-mods-renderer-'));
  const profile=path.join(root,'profile'),home=path.join(root,'codex'),folder=path.join(root,'project');
  for(const p of [profile,home,folder])fs.mkdirSync(p);
  const model=await startModel();
  const now=Date.now(),project='01a1aa55-1234-7000-8000-000000000001';
  const store=(name,value)=>fs.writeFileSync(path.join(home,name),JSON.stringify(value));
  store('auth.json',{auth_mode:'apikey',OPENAI_API_KEY:'local-offline-fixture'});
  store('desktop-mod-controls.json',{branchLines:false,petMotion:false});
  store('.codex-global-state.json',{'electron-persisted-atom-state':{
    'last_completed_onboarding':now,'electron:onboarding-projectless-completed':true,
    'electron:onboarding-welcome-pending':false,'electron:onboarding-primary-runtime-install-requested':true,
    'electron:onboarding-primary-runtime-install-ready':true},
    'local-projects':{[project]:{id:project,name:'Linux QA',rootPaths:[folder],createdAt:now,updatedAt:now}},'project-order':[project]});
  fs.writeFileSync(path.join(home,'config.toml'),'approval_policy="on-request"\napprovals_reviewer="user"\n'+
    'sandbox_mode="workspace-write"\nfeatures.default_mode_request_user_input=true\nmodel_provider="offline"\nmodel="offline-test"\n'+
    '[model_providers.offline]\nname="Offline"\nbase_url="http://127.0.0.1:'+model.address().port+'/v1"\nwire_api="responses"\n');
  const log=fs.openSync(path.join(root,'startup.log'),'w');
  const child=spawn(exe,['--user-data-dir='+profile,'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',
    '--ozone-platform=x11','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
    {stdio:['ignore',log,log],detached:true,env:{...process.env,CODEX_HOME:home,CODEX_ELECTRON_USER_DATA_PATH:profile,
      CHROME_DEVEL_SANDBOX:'/opt/google/chrome/chrome-sandbox',XDG_CONFIG_HOME:path.join(root,'config'),
      XDG_DATA_HOME:path.join(root,'data'),XDG_CACHE_HOME:path.join(root,'cache')}});
  let browser,passed=false;
  try {
    const endpointFile=path.join(profile,'DevToolsActivePort');
    for(let i=0;i<150&&!fs.existsSync(endpointFile)&&child.exitCode===null;i++)await delay(200);
    const endpoint='http://127.0.0.1:'+fs.readFileSync(endpointFile,'utf8').split('\n')[0];
    browser=await chromium.connectOverCDP(endpoint);
    const context=browser.contexts()[0];
    let page;
    for(let i=0;i<100&&!page;i++){
      page=context.pages().find(p=>p.url().startsWith('app://-/index.html'));
      if(!page)await delay(200);
    }
    assert.ok(page,'Native renderer');
    page.setDefaultTimeout(20000);
    await page.locator('[data-app-action-sidebar-project-label="Linux QA"]').first().waitFor();
    const views=page.locator('#csc-saved-views');
    await views.waitFor();
    await views.locator('summary').click();
    await views.locator('select').first().waitFor();
    await views.getByRole('button',{name:'Desktop maintenance…'}).waitFor();
    await views.locator('summary').click();
    console.log('PASS native saved views worker and maintenance entry.');
    const report=await page.evaluate(()=>window.localChatDetails.compatibility);
    assert.equal(report.state,'ready');
    assert.equal(report.features.filter(f=>f.state==='ready').length,27);
    const checkReplyAndPet=['Linux desktop 26.1209.41427','Linux desktop 26.1215.41732',
      'Linux desktop 26.1215.61830','Linux desktop 26.1218.102019'].includes(report.profile);
    await require('./store-workflow.cjs').verifyWorkflow(endpoint,'Linux QA');
    // Check that the normal chat menu and the reply menu both reach the mod.
    await page.locator('[data-csc-chat-key]').first().click({button:'right'});
    await page.getByRole('menuitem',{name:/^Chat colour/}).waitFor();
    await page.keyboard.press('Escape');
    if(checkReplyAndPet) {
      const actions=await page.evaluate(()=>{
        const original=window.showNativeContextMenu;
        if(typeof original!=='function')return [];
        let ids=[];
        try {
          window.showNativeContextMenu=async items=>{ids=items.map(item=>item.id);return null;};
          document.querySelector('[data-local-chat-detail="assistant"]').dispatchEvent(
            new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
          return ids;
        } finally {window.showNativeContextMenu=original;}
      });
      assert.ok(actions.includes('next-step') && actions.includes('outline'),'Native reply menu actions');
      console.log('PASS native reply actions.');
    }
    if(report.profile==='Linux desktop 26.1218.102019') {
      await page.locator('[data-app-action-sidebar-project-label="Linux QA"]').first().click({button:'right'});
      await page.getByRole('menuitem',{name:/^Project colour/}).click();
      await page.locator('dialog.csc-picker[open]').getByRole('heading',{name:'Project colour'}).waitFor();
      await page.keyboard.press('Escape');
      console.log('PASS native project colour menu.');
    }
    await require('./renderer-colours.cjs').verifyColours(endpoint,'Linux QA');
    // Open the additional renderer last so the colour test reconnects to the main window.
    if(checkReplyAndPet) {
      // A reload can leave a new chat open. The dock needs a visible timeline.
      await page.locator('[data-csc-chat-key]').first().click();
      await page.locator('[data-turn-key]').first().waitFor();
      await page.setViewportSize({width:1860,height:1010});
      await page.locator('[data-csc-wide-chat]').first().waitFor();
      const pet=page.locator('.csc-chat-pet');
      await pet.waitFor();
      await Promise.all([context.waitForEvent('page',{timeout:10000}),pet.click()]);
      await pet.waitFor({state:'hidden'});
      console.log('PASS wide chat and floating pet window.');
    }
    // React error boundaries can swallow an exception without a pageerror event.
    const logs=fs.readFileSync(path.join(root,'startup.log'),'utf8');
    assert.equal(/errorMessage="(?:[^"\n]*csc|[^"\n]*(?:is not a function|is not defined))/.test(logs),false,
      'No mod integration exception was caught by the native error boundary');
    passed=true;
    console.log('PASS Linux desktop compatibility report, waiting requests, snooze, catch-up, reply navigation and native colours.');
  } catch(error) {
    console.error('Disposable fixture diagnostics:',root);
    throw error;
  } finally {
    await browser?.close().catch(()=>{});
    const exited=new Promise(resolve=>{if(child.exitCode!==null)resolve();else child.once('exit',resolve);});
    try{process.kill(-child.pid,'SIGTERM')}catch{}
    await Promise.race([exited,delay(5000)]);
    try{process.kill(-child.pid,'SIGKILL')}catch{}
    model.closeAllConnections();await new Promise(resolve=>model.close(resolve));
    fs.closeSync(log);
    if(passed)fs.rmSync(root,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
