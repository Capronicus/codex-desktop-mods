// The renderer asks for additional scan pages, then passes the recorded turn to the desktop navigator.
const assert = require('node:assert/strict');
const path = require('node:path');
const {launchBrowser} = require('./browser.cjs');

(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const thread = '01a1aa55-1234-7000-8000-000000000001';
    const turn = '01a1aa55-1234-7000-8000-000000000002';
    const archived = '01a1aa55-1234-7000-8000-000000000003';
    const archivedTurn = '01a1aa55-1234-7000-8000-000000000004';
    await page.setContent(`<div data-turn-key="here"><span hidden data-csc-origin-thread="${thread}" data-csc-reply-role="turn" data-csc-reply-turn="${turn}"></span>
      <p data-response-annotation-target="message"><button data-file-reference data-file-path="src/tool.js:9" id="source">tool.js</button>
      <a id="remote" href="https://example.org/tool.js">tool.js</a></p></div>`);
    await page.evaluate(({thread, turn, archived, archivedTurn}) => {
      window.requests = [];
      window.electronBridge = {showContextMenu(items) {
        window.lastMenu = items;
        return items.find(item => item.id==='file-history');
      }};
      window.addEventListener('csc-resume', e => { window.jumped = e.detail; });
      window.localChatDetails = {
        listenActions() {},
        async openChat(id) {
          if(id!==archived)throw Error('Unexpected navigation');
          const pane = document.createElement('main');
          pane.dataset.threadUserMessageNavigationContent = '';
          pane.dataset.cscActiveThread = id;
          pane.innerHTML = '<div data-turn-key="archived"><span hidden data-csc-origin-thread="'+id+'" data-csc-reply-role="turn" data-csc-reply-turn="'+archivedTurn+'"></span><p data-response-annotation-target="old">Archived response</p></div>';
          pane.querySelector('p').scrollIntoView = () => {window.landedOn = archivedTurn;};
          document.body.append(pane);
        },
        searchHistory: async () => ({results: [], cursor: null}),
        fileHistory: async request => {
          window.requests.push(request);
          const common = {file: 'src/tool.js', worktree: '/project/worktree-a', skipped: 0};
          if (request.path === 'unresolved.js') return {...common, worktree: null, rows: [], cursor: null};
          if (!request.cursor) return {...common, rows: [], scanning: true, cursor: 'scanning'};
          const first = request.cursor === 'scanning';
          return {...common, scanning: false, cursor: first ? 'more' : null, rows: [{
            title: first ? 'Active editor' : 'Archived editor', archived: !first, project: 'Tools',
            thread: first ? thread : archived, turn: first ? turn : archivedTurn,
            date: first ? '2026-11-01T20:00:00Z' : '2026-10-01T12:00:00Z',
            label: first ? 'Edited src/tool.js' : 'Added src/tool.js'
          }]};
        }
      };
    }, {thread, turn, archived, archivedTurn});
    await page.addScriptTag({path: path.join(__dirname, '../chat-history-search.js')});
    await page.addScriptTag({path: path.join(__dirname, '../sidebar-colours.js')});
    await page.evaluate(() => {installLocalHistorySearch();installChatActions();});
    const show = file => page.evaluate(detail => {
      document.querySelector('#source').focus();
      window.dispatchEvent(new CustomEvent('csc-file-history', {detail}));
    }, {thread, turn, path: file});
    await page.locator('#remote').click({button:'right'});
    assert(!(await page.evaluate(() => lastMenu)).some(item=>item.id==='file-history'));
    await page.locator('#source').click({button:'right'});
    const history = page.getByRole('dialog', {name: 'File history across chats'});
    await history.getByText('Active editor').waitFor();
    assert.deepEqual(await page.evaluate(() => requests.map(r=>r.cursor)), [null, 'scanning']);
    assert.deepEqual(await page.evaluate(() => requests[0]), {thread,turn,path:'src/tool.js',cursor:null});
    await history.getByRole('button', {name: 'Show more'}).click();
    await history.getByText('2 recorded edits, newest first.').waitFor();
    const edits = history.getByRole('list').getByRole('button');
    assert.match(await edits.nth(0).textContent(), /Active editor/);
    assert.match(await edits.nth(1).textContent(), /Archived editor.*Archived.*Added src\/tool\.js/);
    await edits.nth(1).click();
    assert.deepEqual(await page.evaluate(() => jumped), {thread: archived, turn: archivedTurn, role: 'turn', source: 'file-history'});
    await page.waitForFunction(expected => window.landedOn===expected, archivedTurn);
    await show('unresolved.js');
    await history.getByText('The Git worktree for this path could not be identified.').waitFor();
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', {name: 'Search chat history'}).getByRole('searchbox').waitFor();
    await show('src/tool.js');
    await history.getByText('Active editor').waitFor();
    await page.keyboard.press('Escape');
    await history.waitFor({state: 'hidden'});
    console.log('PASS native file right-click, URL exclusion, scan pages, chronological edits, exact archived turn navigation, unresolved checkout and keyboard search.');
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode = 1;});
