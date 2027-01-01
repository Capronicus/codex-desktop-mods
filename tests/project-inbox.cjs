// Synthetic sidebar and private catalogue. No personal desktop database or network service.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const {launchBrowser}=require('./browser.cjs');
const source=file=>path.join(__dirname,'..',file);
const [a,b,c,p,q,native,turn,device,other]=Array.from({length:9},()=>randomUUID());
const scope=createHash('sha256').update('mine').digest('hex');
const now=Date.now();
require('../project-folders.cjs');
test('Windows project folders match aliases, namespace paths and the closest unique parent',async()=>{
  const lookups=[];
  const folders=globalThis[Symbol.for('codex.mods.projectFolders')](path.win32,async root=>{
    lookups.push(root);
    return 'C:\\Users\\RunnerAdmin\\AppData\\Studio';
  });
  const short='C:\\Users\\RUNNER~1\\AppData\\Studio';
  await folders.add(short,p);
  assert.equal(folders.owner(short),p);
  assert.equal(folders.owner('\\\\?\\C:\\Users\\runneradmin\\appdata\\studio\\art'),p);
  assert.equal(folders.owner('c:/users/runneradmin/appdata/Studio-old'),null);
  await folders.add('c:/users/runneradmin/appdata/studio/art',q);
  assert.equal(folders.owner('C:/Users/RunnerAdmin/AppData/Studio/Art/assets'),q);
  await folders.add('C:/Users/RunnerAdmin/AppData/Studio',q);
  assert.equal(folders.owner('C:/Users/RunnerAdmin/AppData/Studio/other'),null);
  await folders.add('\\\\server\\share\\DATA~1',p);
  assert.equal(folders.owner('\\\\?\\UNC\\server\\share\\DATA~1\\dir'),p);
  assert.deepEqual(lookups,[short]);
});
async function catalogue(dir){
  const write=(name,doc)=>fs.writeFile(path.join(dir,name),JSON.stringify(doc));
  const folder=path.join(dir,'studio');
  await fs.mkdir(path.join(dir,'desktop-mods'));
  await fs.mkdir(path.join(dir,'chat-sync'));
  await write('auth.json',{tokens:{account_id:'mine'}});
  await write('.codex-global-state.json',{'local-projects':{
    [p]:{name:'Tartarus',rootPaths:[folder]},
    [q]:{name:'TARTARUS',chatGptBacking:{accountId:'mine',projectId:'g-p-test'}}},
    'projectless-thread-ids':[a],
    'electron-persisted-atom-state':{'sidebar-custom-sections-v3':{
      mine:{sections:[{name:'Artwork',itemKeys:['codex:thread:local:'+b]}]},
      theirs:{sections:[{name:'Different account',itemKeys:['codex:thread:local:'+b]}]}}}});
  await write('chat-sync/config.json',{device,project_links:{[p]:{shared:other,folder}}});
  await write('chat-sync/delivery.json',{device,chats:{[b]:{origin:{device:other,name:'Work desktop'}}}});
  const db=new DatabaseSync(path.join(dir,'state_5.sqlite'));
  db.exec('CREATE TABLE threads(id,name,cwd,project_id,updated_at_ms,thread_section_id,archived,source);CREATE TABLE projects(id,name,metadata)');
  db.prepare('INSERT INTO projects VALUES(?,?,?)').run(native,'Native',JSON.stringify({'codex.localProjectId':q}));
  const add=db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?,?)');
  add.run(a,'Sort reference photos',folder,null,now,null,0,'cli');
  add.run(b,'Release notes',path.join(folder,'docs'),null,now,'01984de2-8f74-7c91-a3b2-5c5e937cf318',0,'cli');
  add.run(c,'Cloud review',folder,native,now,null,0,'cli');
  add.run(randomUUID(),'Archived',dir,null,now,null,1,'cli');
  add.run(randomUUID(),'Agent',dir,null,now,null,0,'subagent');
  db.close();
  const notes=new DatabaseSync(path.join(dir,'desktop-mods/next-steps.sqlite'));
  notes.exec('CREATE TABLE notes(account,thread,id,turn,role,body,created,done)');
  const step=notes.prepare('INSERT INTO notes VALUES(?,?,?,?,?,?,?,?)');
  step.run(scope,b,randomUUID(),turn,'user','Export the artwork',now,0);
  step.run(scope,b,randomUUID(),turn,'assistant','Done',now+10,1);
  step.run('another',c,randomUUID(),turn,'assistant','Secret',now,0);
  notes.close();
  const frame={url:'app://-/index.html'},event={senderFrame:frame,sender:{mainFrame:frame}},handlers=new Map();
  new Function('require','process',await fs.readFile(source('chat-details-main.cjs'),'utf8'))(
    name=>name==='electron'?{ipcMain:{handle:(id,fn)=>handlers.set(id,fn)}}:require(name),{env:{CODEX_HOME:dir}});
  const read=handlers.get('local-sidebar:saved-view-data');
  await assert.rejects(()=>read({...event,senderFrame:{}},{inbox:true}));
  await assert.rejects(()=>handlers.get('local-chat-actions:context')(event,{action:'move-chats',chats:[a],scope:'wrong'}));
  const compact=await read(event,{compact:true});
  assert.equal(compact.chats.find(r=>r.id===b).project,p);
  assert.ok(!compact.chats.some(r=>r.step||r.sections));
  const result=await read(event,{inbox:true});
  assert.equal(result.account,scope);
  assert.equal(result.chats.length,3);
  assert.equal(result.chats.find(r=>r.id===c).project,q);
  assert.ok(!JSON.stringify(result).includes('Secret'));
  assert.ok(!JSON.stringify(result).includes('Different account'));
  await write('auth.json',{tokens:{account_id:'theirs'}});
  const changed=await read(event,{inbox:true});
  assert.equal(changed.details[q].cloud,null);
  assert.ok(!changed.chats.some(r=>r.step));
  return result;
}
test('inbox, project identities, batch review, active requests and scoped Recents',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'project-inbox-'));
  const browser=await launchBrowser();
  try{
    const inbox=await catalogue(dir);
    const page=await browser.newPage({viewport:{width:980,height:780},colorScheme:'dark'});
    page.setDefaultTimeout(5000);
    const row=(id,host='local')=>'<div role="listitem"><div data-app-action-sidebar-thread-host-id="'+host+'" data-csc-chat-key="local:'+id+'">Same title</div></div>';
    const html='<style>:root{color-scheme:dark}body{font:14px system-ui}aside{width:300px}</style><aside data-app-action-sidebar-scroll>'+
      '<div data-app-action-sidebar-project-list-id="p">'+row(b)+row(c)+'</div>'+
      '<div data-sidebar-project-container-id="chats">'+row(a)+row(b)+row(b,'other')+row(c)+'</div></aside>';
    await page.route('http://localhost/',r=>r.fulfill({contentType:'text/html',body:html}));
    await page.goto('http://localhost/');
    for(const f of ['project-inbox.js','sidebar-views.js'])await page.addScriptTag({path:source(f)});
    await page.evaluate(({inbox,a,b,c,p,q,turn,now})=>{
      const visit='codex.mods.project-visit.v1/'+inbox.account+'/';
      localStorage.setItem(visit+p,String(now-60000));localStorage.setItem(visit+q,String(now-60000));
      window.state={waiting:[{thread:c,turn,prompt:'Which design?',since:now}],running:[],snoozed:[]};
      window.cscGroupActivity={snapshot:()=>state};
      window.localChatDetails={
        featureStates:{next_chat_needing_me:'ready',project_catchup:'ready'},
        savedViewData:async opts=>opts?.inbox?structuredClone(inbox):{chats:[],account:inbox.account,projects:{},devices:{}},
        openModControls:async action=>{window.move=action;},openChat:id=>{window.opened=id;},
        projectInsights:async opts=>({rows:opts.threads.map(thread=>({thread,turn,date:now,summary:'Draft completed'}))})
      };
      window.addEventListener('csc-resume',e=>window.jump=e.detail);
      installSidebarViews();
    },{inbox,a,b,c,p,q,turn,now});
    const recents=page.locator('[data-sidebar-project-container-id="chats"]');
    const before=await recents.innerHTML();
    const visible=()=>recents.locator('[data-csc-chat-key]:visible').count();
    assert.equal(await visible(),4);
    await page.locator('#csc-saved-views summary').click();
    const clean=page.getByLabel('Hide chats already shown above');
    const duplicate=recents.locator('[data-csc-chat-key="local:'+b+'"]').first();
    await clean.check();await duplicate.waitFor({state:'hidden'});
    assert.equal(await visible(),3);
    const group=page.locator('[data-app-action-sidebar-project-list-id]');
    await group.evaluate(n=>n.setAttribute('aria-hidden','true'));await duplicate.waitFor();
    await group.evaluate(n=>n.removeAttribute('aria-hidden'));await duplicate.waitFor({state:'hidden'});
    // During the collapse animation the project can still have measurable rows.
    await group.evaluate(n=>n.setAttribute('data-app-action-sidebar-project-collapsed','true'));
    await duplicate.waitFor();
    await group.evaluate(n=>n.removeAttribute('data-app-action-sidebar-project-collapsed'));
    await duplicate.waitFor({state:'hidden'});
    await page.evaluate(()=>{state.snoozed=state.waiting;state.waiting=[];window.dispatchEvent(new Event('csc-group-activity'));});
    assert.equal(await visible(),3);
    await clean.uncheck();await duplicate.waitFor();
    assert.equal(await recents.innerHTML(),before);
    await page.evaluate(()=>{state.waiting=state.snoozed;state.snoozed=[];});
    const box=page.locator('#csc-inbox'),click=name=>box.getByRole('button',{name,exact:true}).click();
    const open=()=>page.locator('#csc-project-inbox-open').click();
    await open();await box.getByText('Sort reference photos',{exact:true}).click();
    assert.equal(await page.evaluate(()=>window.opened),a);
    await open();await click('Needs my input');
    await box.getByText(/Which design/).click();
    assert.equal(await page.evaluate(()=>window.jump.thread),c);
    await open();await click('Open next steps');await box.getByText(/Export the artwork/).click();
    assert.deepEqual(await page.evaluate(()=>[jump.thread,jump.turn,jump.role]),[b,turn,'user']);
    await open();await click('Finished since last visit');
    await box.getByText(/Draft completed/).waitFor();
    assert.equal(await box.locator('.inbox-link').count(),1);
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),'codex.mods.project-visit.v1/'+scope+'/'+p),String(now-60000));
    await click('Projects');await box.getByLabel('Same names only').check();
    assert.equal(await box.locator('details').count(),2);
    assert.match(await box.innerText(),/g-p-test/);
    const project=box.locator('details').filter({hasText:'Work desktop'});
    await project.locator('summary').click();
    await project.getByLabel('Select Release notes').check();
    if(process.env.INBOX_SCREENSHOT)await page.screenshot({path:process.env.INBOX_SCREENSHOT});
    await page.setViewportSize({width:340,height:650});
    assert.ok(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
    await click('Review move…');
    assert.match(await box.innerText(),/Pinned · Artwork/);
    assert.equal(await page.evaluate(()=>window.move),undefined);
    await click('Back');await click('Review move…');await click('Choose destination…');
    assert.deepEqual(await page.evaluate(()=>window.move),{action:'move-chats',scope,chats:[b]});
    await open();
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('csc-effects-account',{detail:'changed'})));
    await box.waitFor({state:'detached'});
  }finally{await browser.close();await fs.rm(dir,{recursive:true,force:true});}
});
