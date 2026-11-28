// Use only a disposable native desktop profile with at least two fixture chats.
// node tests/renderer-colours.cjs <loopback CDP URL> <fixture project name>
const assert = require('node:assert/strict');
const {chromium} = require('./browser.cjs');
async function verifyColours(endpoint, projectName) {
  const url = new URL(endpoint);
  assert.equal(url.hostname, '127.0.0.1', 'A disposable loopback renderer is required');
  const browser = await chromium.connectOverCDP(endpoint);
  try {
    const page = browser.contexts()[0].pages().find(p=>p.url().startsWith('app://-/index.html'));
    assert.ok(page, 'Desktop renderer');
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error=>errors.push(error.message));
    await page.locator('dialog[open] button').filter({hasText:/^Close$/}).evaluateAll(nodes=>nodes.forEach(n=>n.click()));
    const project=page.locator('[data-app-action-sidebar-project-label]').filter({has:page.locator('[data-csc-project-label]',{hasText:projectName})}).first();
    await project.waitFor();
    const projectId=await project.getAttribute('data-app-action-sidebar-project-id');
    assert.ok(projectId);
    const owned=page.locator('[data-csc-chat-key][data-csc-owner="'+projectId+'"]');
    await owned.first().waitFor();
    const ids=[...new Set(await owned.evaluateAll(nodes=>nodes.map(n=>n.dataset.cscChatKey)))];
    assert.ok(ids.length >= 2, 'Two native chat rows inherit the fixture project');
    const picker=page.locator('dialog.csc-picker[open]');
    async function open(row) {
      await row.evaluate(n=>n.dispatchEvent(new MouseEvent('contextmenu',{shiftKey:true,bubbles:true,cancelable:true})));
      await picker.waitFor();
    }
    async function colour(row) {
      return row.locator('[data-csc-chat-label],[data-csc-project-label]').first().evaluate(n=>{
        const context=new OffscreenCanvas(1,1).getContext('2d');
        context.fillStyle=getComputedStyle(n).color;context.fillRect(0,0,1,1);
        return [...context.getImageData(0,0,1,1).data].join(',');
      });
    }
    async function equalColour(row, value) {
      await page.waitForFunction(({selector,value})=>{
        const label=document.querySelector(selector)?.querySelector('[data-csc-chat-label],[data-csc-project-label]');
        if(!label)return false;
        const context=new OffscreenCanvas(1,1).getContext('2d');
        context.fillStyle=getComputedStyle(label).color;context.fillRect(0,0,1,1);
        return [...context.getImageData(0,0,1,1).data].join(',')===value;
      },{selector:await row.evaluate(n=>n.dataset.cscChatKey?'[data-csc-chat-key="'+n.dataset.cscChatKey+'"]':'[data-app-action-sidebar-project-id="'+n.dataset.appActionSidebarProjectId+'"]'),value});
    }
    const chat=id=>page.locator('[data-csc-chat-key="'+id+'"]').first();
    await project.click({button:'right'});
    await page.getByRole('menuitem',{name:/^Project colour/}).click();
    await picker.waitFor();
    assert.equal(await picker.locator('h2').innerText(),'Project colour');
    await picker.getByRole('button',{name:'Coral',exact:true}).click();
    const red=await colour(project);
    await equalColour(chat(ids[0]),red);await equalColour(chat(ids[1]),red);
    await open(chat(ids[0]));
    assert.equal(await picker.locator('h2').innerText(),'Chat colour');
    await picker.getByRole('button',{name:'Violet',exact:true}).click();
    const violet=await colour(chat(ids[0]));assert.notEqual(violet,red);
    await equalColour(chat(ids[1]),red);
    await open(project);
    await picker.getByRole('button',{name:'Save swatch',exact:true}).click();
    await picker.getByRole('checkbox',{name:'Override all chat colours'}).check();
    await picker.getByRole('button',{name:'Coral',exact:true}).click();
    await equalColour(chat(ids[0]),red);
    await open(project);
    await picker.getByRole('checkbox',{name:'Override all chat colours'}).uncheck();
    await picker.getByRole('button',{name:'Use default colour',exact:true}).click();
    await equalColour(chat(ids[0]),red);await equalColour(chat(ids[1]),red);
    await page.reload();
    await chat(ids[0]).waitFor();
    await equalColour(chat(ids[0]),red);await equalColour(chat(ids[1]),red);
    const saved=await page.evaluate(()=>window.localChatDetails.colours('read',[],null));
    assert.ok(saved.entries.some(([key,value])=>key.startsWith('swatch/')&&value));
    assert.equal(errors.length,0,errors.join('\n'));
    console.log('PASS real native project inheritance, individual overrides, permanent group override, saved swatches and reload persistence.');
  } finally { await browser.close(); }
}
module.exports={verifyColours};
if(require.main===module)verifyColours(process.argv[2],process.argv[3]).catch(error=>{console.error(error);process.exitCode=1;});
