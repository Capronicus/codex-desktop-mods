const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const {launchBrowser} = require('./browser.cjs');

test('maintenance requires a current review and a second action', async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.setContent('<iframe width="320" height="680"></iframe>');
    await page.evaluate(source => {
      window.calls = [];
      const prepared = {version:'0.17.0',build:'26.1209.41427'};
      const state = {platform:'Linux',desktop:prepared.build,state:'ready',plugin:prepared,prepared,
        running:{...prepared,version:'0.16.2'},features:[{state:'ready',label:'Chat colours'}],
        cache:{total:2**31,reclaimable:2**30,review:'first',copies:['current','unused'].map((reason,i) =>
          ({name:'runtime-1234567890abcdef-tmpabcd123'+i,modified:123,bytes:2**30,reason}))}};
      window.addEventListener('message', e => {
        const {id,method,params} = e.data;
        if (id == null) return;
        let result = {hostContext:{theme:'dark'}};
        if (method === 'tools/call') {
          window.calls.push(params);
          if (params.name === 'clean_unused_mod_copies') {
            if (params.arguments.review === 'first') {
              state.cache.review = 'second';
              result = {isError:true,content:[{text:'Preview changed. Refresh first.'}]};
            } else {
              state.cache = {...state.cache,total:2**30,reclaimable:0,review:null,copies:state.cache.copies.slice(0,1)};
              result = {structuredContent:{...state,removed:1}};
            }
          } else result = {structuredContent:state};
        }
        e.source.postMessage({jsonrpc:'2.0',id,result},'*');
      });
      document.querySelector('iframe').srcdoc = source;
    }, await fs.readFile(path.join(__dirname,'..','maintenance.html'),'utf8'));
    const app = page.frameLocator('iframe');
    const click = id => app.locator('#'+id).click();
    const calls = () => page.evaluate(() => window.calls);
    await click('review');
    assert.match(await app.locator('#question').textContent(), /1.00 GiB/);
    assert.ok(await app.locator('body').evaluate(el => el.scrollWidth <= el.clientWidth));
    await click('cancel');
    assert.deepEqual((await calls()).map(c=>c.name), ['desktop_maintenance_status']);
    await click('review');
    await click('remove');
    await app.getByText('Preview changed. Refresh first.').waitFor();
    assert.equal(await app.locator('#remove').isVisible(), false);
    await click('refresh');
    await click('review');
    await click('remove');
    await app.getByText('Removed 1 unused copy.').waitFor();
    assert.equal(await app.locator('#review').isVisible(), false);
    assert.deepEqual((await calls()).filter(c=>c.name==='clean_unused_mod_copies').map(c=>c.arguments),
      [{review:'first'},{review:'second'}]);
  } finally { await browser.close(); }
});
