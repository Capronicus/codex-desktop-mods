const assert = require('node:assert/strict');
const path = require('node:path');
const {launchBrowser} = require('./browser.cjs');

// Two renderer windows share a real web storage origin. Their native chat
// projections can disconnect and reconnect independently of the current filter.
async function testSnoozes(browser) {
  const context=await browser.newContext();
  await context.route('http://localhost/',route=>route.fulfill({contentType:'text/html',body:'<aside data-app-action-sidebar-scroll><div id="tools"></div><div id="menu"></div></aside>'}));
  const first=await context.newPage(),second=await context.newPage();
  async function start(page) {
    await page.goto('http://localhost/');
    for(const file of ['sidebar-activity.js','group-chat-tools.js'])await page.addScriptTag({path:path.resolve(__dirname,'..',file)});
    await page.evaluate(()=>{
      let records=new Map(),cursor=0;
      const refs=[],cleanups=[];
      const react={useMemo:fn=>fn(),useRef:value=>refs[cursor++]||=( {current:value} ),
        useSyncExternalStore:(_,read)=>read(),useEffect:fn=>{const index=cursor++;cleanups[index]?.();cleanups[index]=fn();}};
      const hooks={i1:(_,fn)=>fn,_U:(fn,spec)=>fn?fn(spec,{get:()=>[]}):null};
      const native={cloudStatuses:()=>null,liveChats:()=>records,local:(_,key,id)=>({...records.get(key),thread:id})};
      const app=createSidebarActivity(react,hooks,{},native);
      window.setRequests=rows=>{
        records=new Map(rows.map(row=>['local:'+row.thread,row]));cursor=0;
        app.useSections({entries:[],customSectionsState:{sections:[]}}); // Empty sidebar filter.
      };
      installGroupChatTools({featureStates:{next_chat_needing_me:'ready',request_snooze:'ready'},openChat:()=>{}},document.querySelector('#tools'),document.querySelector('#menu'));
    });
  }
  const a={thread:'one',hostId:'local',state:'input',turn:'turn-1',request:'request-1',item:'item-1',title:'Design',prompt:'Choose a colour',at:1000,onset:1000};
  const b={thread:'two',hostId:'local',state:'approval',turn:'turn-2',request:'request-2',item:'item-2',title:'Build',prompt:'Run tests?',at:2000,onset:2000};
  const set=(page,rows)=>page.evaluate(rows=>window.setRequests(rows),rows);
  const check=(page,waiting,snoozed)=>page.waitForFunction(({waiting,snoozed})=>{
    const state=window.cscGroupActivity.snapshot();
    return state.waiting.map(r=>r.thread).join(',')===waiting&&state.snoozed.map(r=>r.thread).join(',')===snoozed;
  },{waiting,snoozed},{polling:30,timeout:7000}).catch(async error=>{throw Error('Expected '+waiting+' / '+snoozed+', got '+JSON.stringify(await page.evaluate(()=>cscGroupActivity.snapshot())),{cause:error});});
  try{
    await start(first);await start(second);await set(first,[a,b]);await set(second,[a,b]);
    await first.getByRole('button',{name:'Manage waiting requests…'}).click();
    const box=first.getByRole('dialog',{name:'Waiting requests'}),design=box.getByRole('article',{name:'Design'});
    await box.getByLabel('Snooze duration').selectOption('15');
    await design.getByRole('button',{name:'Snooze',exact:true}).click();
    await check(first,'two','one');await check(second,'two','one');
    const until=await first.evaluate(()=>cscGroupActivity.snapshot().snoozed[0].until);
    assert(until-Date.now()>14*60000&&until-Date.now()<=15*60000);
    await box.getByRole('button',{name:'Undo snooze'}).click();await check(second,'one,two','');
    await design.getByRole('button',{name:'Snooze',exact:true}).click();await check(second,'two','one');
    await start(first);await set(first,[a,b]);await check(first,'two','one');
    await first.getByRole('button',{name:'Manage waiting requests…'}).click();
    await design.getByRole('button',{name:'Wake now'}).click();await check(second,'one,two','');
    await design.getByRole('button',{name:'Snooze',exact:true}).click();await check(second,'two','one');
    await set(first,[]);await check(first,'','');                 // Disconnected first window.
    await set(second,[b]);await check(second,'two','');          // Question answered elsewhere.
    await set(first,[b]);await check(first,'two','');           // Reconnected, filter still empty.
    const replacement={...a,request:'request-3',prompt:'Choose a size'};
    await set(first,[replacement,b]);await set(second,[replacement,b]);await check(first,'one,two','');
    let data=await second.evaluate(()=>cscGroupActivity.snapshot());
    assert.equal(data.waiting[0].prompt,'Choose a size');assert.deepEqual(data.groups,[]);
    await first.bringToFront();
    const short=await second.evaluate(()=>cscGroupActivity.snooze(cscGroupActivity.snapshot().waiting[0].requestKey,2500));
    assert(short);await check(first,'two','one');await check(first,'one,two','');
    await second.evaluate(()=>cscGroupActivity.snooze(cscGroupActivity.snapshot().waiting[0].requestKey,2500));
    await check(first,'two','one');await set(first,[b]);await set(second,[b]);
    await second.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.includes('request-3')));
    await check(first,'two','');await check(second,'two','');
    console.log('PASS snooze and wake controls, two windows, reload, disconnected and filtered queue, independent replacement requests and expiry');
  }finally{await context.close();}
}

(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const markup = `<aside data-app-action-sidebar-scroll>
      <div id="tools"><div id="menu"></div></div>
      <button data-app-action-sidebar-project-id="work" data-app-action-sidebar-project-label="Work">Work</button>
      <div data-sidebar-project-container-id="custom:reading"><button data-app-action-sidebar-section-toggle><span data-app-action-sidebar-section-heading="Reading">Reading</span></button></div>
    </aside>`;
    await page.route('http://localhost/',route=>route.fulfill({contentType:'text/html',body:markup}));
    await page.goto('http://localhost/');
    await page.addScriptTag({path:path.resolve(__dirname,'..','group-chat-tools.js')});
    await page.evaluate(()=>{
      const groups=[{key:'project:work',label:'Work',running:2,waiting:1},{key:'section:reading',label:'Reading',running:0,waiting:1}];
      const waiting=[{thread:'old',kind:'approval',prompt:'Allow the build?',groupKeys:['section:reading']},
        {thread:'new',kind:'input',prompt:'Which target?',groupKeys:['project:work']}];
      window.fixture={opened:[],groups,waiting,modes:new Map()};
      window.cscGroupActivity={
        snapshot:()=>({groups,waiting}),
        getMode:key=>fixture.modes.get(key)||'inherit',
        setMode:(key,mode)=>{fixture.modes.set(key,mode);window.dispatchEvent(new Event('csc-activity-order-changed'));return true;}
      };
      installGroupChatTools({featureStates:{group_sort_modes:'ready',next_chat_needing_me:'ready'},
        openChat:id=>fixture.opened.push(id)},document.querySelector('#tools'),document.querySelector('#menu'));
    });
    const next=page.getByRole('button',{name:'Next chat needing me (2)'});
    await next.waitFor();
    assert((await next.getAttribute('title')).includes('Allow the build?'));
    await page.getByRole('button',{name:'1 waiting for you in Work'}).click();
    await page.keyboard.press('Control+Alt+j');
    assert.deepEqual(await page.evaluate(()=>fixture.opened),['new','old']);
    await page.getByRole('button',{name:'Sort chats in a group…'}).click();
    const box=page.getByRole('dialog',{name:'Sort chats in a group'});
    await box.getByLabel('Project or section').selectOption('section:reading');
    await box.getByLabel('Chat order').selectOption('manual');
    await box.getByLabel('Project or section').selectOption('project:work');
    assert.equal(await box.getByLabel('Chat order').inputValue(),'inherit');
    await box.getByLabel('Chat order').selectOption('attention');
    await box.getByRole('button',{name:'Done'}).click();
    await page.evaluate(()=>{
      fixture.waiting.shift();
      fixture.groups[1].waiting=0;
      window.dispatchEvent(new Event('csc-group-activity'));
      window.dispatchEvent(new CustomEvent('csc-group-sort',{detail:{key:'section:reading'}}));
    });
    assert.equal(await box.getByLabel('Chat order').inputValue(),'manual');
    await box.getByRole('button',{name:'Done'}).click();
    await page.getByRole('button',{name:'Next chat needing me (1)'}).click();
    assert.equal(await page.evaluate(()=>fixture.opened.at(-1)),'new');
    await page.evaluate(()=>{
      fixture.waiting.length=0; fixture.groups[0].waiting=0;
      window.dispatchEvent(new Event('csc-group-activity'));
    });
    await page.getByRole('button',{name:'Next chat needing me',exact:true}).click();
    await page.getByRole('status').getByText('No chats are waiting for you.').waitFor();
    assert.equal(await page.locator('.csc-group-counts button').count(),0);
    console.log('PASS scoped badges, oldest request keyboard navigation, empty and resolved states, and independent group preferences');
    await testSnoozes(browser);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
