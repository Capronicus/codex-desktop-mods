const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('/usr/lib/chatgpt/resources/cua_node/lib/node_modules/playwright-core');

(async () => {
  const browser = await chromium.launch({channel:'chrome',chromiumSandbox:true});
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
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
