// Desktop main process. Transcript access stays inside the existing local readers.
;(() => {
  const {ipcMain, app} = require('electron');
  const fs = require('node:fs');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const home = path.resolve(process.env.CODEX_HOME || path.join(require('node:os').homedir(), '.codex'));
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const pageSize = 24;
  const familyPage = 80;
  const history = () => globalThis[Symbol.for('codex.mods.history')];
  const validId = value => typeof value === 'string' && uuid.test(value);
  const clip = (s, len) => s.length <= len ? s : s.slice(0, len - 1) + '…';
  const number = value => Number.isSafeInteger(value) && value >= 0;
  function page(input) {
    if (input == null) return 0;
    if (!number(input)) throw Error('Invalid page.');
    return input;
  }

  // Relative paths, bare filenames, and quoted Markdown paths may all be useful
  // when comparing a coding conversation. Do not follow or open any path here.
  function fileMentions(text) {
    const found = new Set();
    const add = name => {
      let value = name.trim().replace(/[.,;:!?]+$/, '');
      if (/^[a-z][a-z\d+.-]*:\/\//i.test(value) || !value || value.length > 512) return;
      if (/[\\/]/.test(value) || /^(?:[\w.-]+\.(?:[a-z][\w]{0,7})|Makefile|Dockerfile|\.gitignore)(?::\d+(?::\d+)?)?$/i.test(value))
        found.add(value);
    };
    // Process the complete link target first so paths with spaces survive.
    const prose = text.replace(/\[[^\]\n]*\]\((?:<([^>\n]+)>|([^()\n]+))\)/g, (_, a, b) => {
      add(a || b); return ' ';
    }).replace(/https?:\/\/[^\s<>`]+/g, ' ');
    for (const m of prose.matchAll(/`([^`\r\n]+)`/g)) {
      if (/^(?:[A-Za-z]:[\\/]|\.{0,2}[\\/]|[\w.@-]+[\\/])[^*`'"=|<>]*\.[A-Za-z\d]{1,9}(?::\d+(?::\d+)?)?$/.test(m[1])) add(m[1]);
    }
    for (const m of prose.matchAll(/(?:^|[\s(`'"])((?:[\w.@~+:-]+[\\/]|[\\/])*(?:[\w@+.-]+\.(?:[A-Za-z][A-Za-z\d]{0,7})|Makefile|Dockerfile|\.gitignore)(?::\d+(?::\d+)?)?)(?=$|[\s)\],;.!?`'"])/g))
      add(m[1]);
    return [...found];
  }
  function messageList(turn) { return (turn?.messages || []).filter(m => m && typeof m.text === 'string' && ['user','assistant'].includes(m.role)); }
  function sameTurn(left, right) {
    const a = messageList(left), b = messageList(right);
    if (!validId(left.turn) || !validId(right.turn) || a.length !== b.length) return false;
    if (!a.every((m,i) => m.role === b[i].role && m.text === b[i].text)) return false;
    if (left.turn === right.turn) return true;
    // Some copies regenerate turn IDs. Repeated prompts on separate branches
    // only count as inherited when their recorded message times also agree.
    return a.length > 0 && a.every((m,i) => m.date && m.date === b[i].date);
  }
  function lastShared(a, b) {
    let i = 0;
    while (i < Math.min(a.length, b.length) && sameTurn(a[i], b[i])) i++;
    // Compacted or truncated histories can start at a different inherited turn.
    // Beyond the shared prefix, require the same turn UUID as well as its text.
    const positions = new Map(a.map((turn, index) => [turn.turn, index]));
    for (let j = b.length - 1; j >= i; j--) {
      const k = positions.get(b[j].turn);
      if (validId(b[j].turn) && k != null && k >= i && sameTurn(a[k], b[j])) return [k, j];
    }
    return [i-1, i-1];
  }
  function passage(turn) {
    const messages = messageList(turn);
    const files = [...new Set(messages.flatMap(m => fileMentions(m.text)))];
    const prompt = messages.filter(m => m.role === 'user').map(m => m.text).join('\n\n');
    const reply = messages.filter(m => m.role === 'assistant').map(m => m.text).join('\n\n');
    return {turn:turn.turn, prompt:clip(prompt, 700), reply:clip(reply, 1000),
      files:files.slice(0, 32), fileCount:files.length};
  }
  async function compare(thread, other, offset) {
    if (!validId(other) || other === thread) throw Error('Choose a different branch.');
    const [left, right] = await Promise.all([history().readThread(thread), history().readThread(other)]);
    if (!left || !right) throw Error('A branch history is unavailable on this desktop.');
    if (!(left.fork === other || right.fork === thread || (left.fork && left.fork === right.fork)))
      throw Error('Choose a parent, child or sibling of this chat.');
    const [li, ri] = lastShared(left.turns, right.turns);
    function side(doc, at) {
      const first = at + 1;
      return {thread:doc.thread, shared:at >= 0 ? passage(doc.turns[at]) : null, count:doc.turns.length-first,
        turns:doc.turns.slice(first+offset, first+offset+pageSize).map(passage)};
    }
    return {left:side(left, li), right:side(right, ri), next:offset+pageSize};
  }

  // The catalogue has no field for a user-created fork. Read just the header of
  // each candidate in bounded batches and reuse results between related chats.
  const parents = new Map();
  async function parentOf(thread) {
    const cached = parents.get(thread);
    if (cached && Date.now()-cached.at < 60000) return cached.value;
    const value = await history().readFork(thread);
    parents.set(thread, {value, at:Date.now()});
    if (parents.size > 4096) parents.delete(parents.keys().next().value);
    return value;
  }
  async function family(thread, offset) {
    const [rows, parent] = await Promise.all([history().listThreads(), parentOf(thread)]);
    const matches = [];
    if (offset === 0 && validId(parent)) {
      const row = rows.find(r => r.thread === parent);
      matches.push({thread:parent, title:row?.title || parent, relation:'Parent'});
    }
    const candidates = rows.slice(offset, offset+familyPage).filter(r => validId(r.thread) && r.thread !== thread && r.thread !== parent);
    for (let i = 0; i < candidates.length; i += 6) {
      const batch = candidates.slice(i, i+6);
      const ids = await Promise.all(batch.map(r => parentOf(r.thread).catch(() => null)));
      batch.forEach((r, ix) => {
        const relation = ids[ix] === thread ? 'Child' : parent && ids[ix] === parent ? 'Sibling' : null;
        if (relation) matches.push({thread:r.thread, title:r.title || r.thread, relation});
      });
    }
    return {matches, next:offset+familyPage < rows.length ? offset+familyPage : null};
  }
  async function usage(thread, offset) {
    const getUsage = globalThis[Symbol.for('codex.mods.turnUsage')];
    const [details, doc] = await Promise.all([getUsage(thread), history().readThread(thread)]);
    const prompts = new Map((doc?.turns || []).filter(t => validId(t.turn)).map(t => [t.turn, messageList(t).find(m => m.role === 'user')?.text]));
    const recorded = Object.entries(details || {}).filter(([id, entry]) => validId(id) && number(entry?.tokens));
    recorded.sort((a,b) => b[1].tokens - a[1].tokens || (a[1].start || 0) - (b[1].start || 0) || a[0].localeCompare(b[0]));
    return {count:recorded.length, total:recorded.reduce((sum,[,entry]) => sum+entry.tokens, 0),
      unmeasured:[...new Set([...prompts.keys(), ...Object.keys(details || {})])].length-recorded.length,
      rows:recorded.slice(offset,offset+pageSize).map(([turn, e]) => ({
        turn, tokens:e.tokens, parts:e.parts, start:e.start, prompt:clip(prompts.get(turn) || '', 200)
      })), next:offset+pageSize < recorded.length ? offset+pageSize : null};
  }

  function account() {
    let id = '';
    try { id = JSON.parse(fs.readFileSync(path.join(home,'auth.json'),'utf8')).tokens?.account_id || ''; }
    catch (e) { if (e.code !== 'ENOENT') throw Error('The desktop account could not be read.'); }
    return crypto.createHash('sha256').update(id).digest('hex');
  }
  let db;
  app?.once('will-quit', () => { db?.close(); db=null; });
  function notesDB() {
    if (db) return db;
    const dir = path.join(home,'desktop-mods');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const {DatabaseSync} = require('node:sqlite');
    const conn = new DatabaseSync(path.join(dir, 'next-steps.sqlite'));
    try {
      conn.exec(`PRAGMA busy_timeout=3000;
        CREATE TABLE IF NOT EXISTS notes(account TEXT NOT NULL,thread TEXT NOT NULL,id TEXT NOT NULL,
          turn TEXT NOT NULL,role TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,done INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (account,thread,id));
        CREATE INDEX IF NOT EXISTS notes_thread ON notes(account,thread,done,created);`);
      db = conn;
      return db;
    } catch(e) { conn.close(); throw e; }
  }
  function notes(thread, input, scope) {
    const conn = notesDB(), offset = page(input.offset);
    const active = conn.prepare('SELECT count(*) AS n FROM notes WHERE account=? AND thread=? AND done=0').get(scope,thread).n;
    const rows = conn.prepare('SELECT id,turn,role,body,created,done FROM notes WHERE account=? AND thread=? ORDER BY done,created DESC,id LIMIT ? OFFSET ?')
      .all(scope,thread,pageSize+1,offset);
    return {scope, active, rows:rows.slice(0,pageSize), next:rows.length>pageSize ? offset+pageSize : null};
  }
  async function request(event, input) {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !/^app:\/\/-\/(?:index|detached-window)\.html(?:[?#]|$)/.test(event.senderFrame.url) || !validId(input?.thread))
      throw Error('Choose a local chat.');
    const {op, thread} = input;
    if (op === 'family') return family(thread, page(input.offset));
    if (op === 'compare') return compare(thread, input.other, page(input.offset));
    if (op === 'usage') return usage(thread, page(input.offset));
    const scope = account();
    if (op === 'notes') return notes(thread,input,scope);
    if (op === 'turns') {
      const doc = await history().readThread(thread);
      const turns = (doc?.turns || []).filter(t => validId(t.turn)).reverse(), offset = page(input.offset);
      return {rows:turns.slice(offset,offset+pageSize).map(t => ({turn:t.turn,
        prompt:clip(messageList(t).find(m => m.role==='user')?.text || t.turn, 140)})),
        next:offset+pageSize<turns.length ? offset+pageSize : null};
    }
    if (!validId(input.id) || input.scope !== scope) throw Error('The desktop account changed. Reopen this chat review.');
    const conn = notesDB();
    if (op === 'add') {
      if (!validId(input.turn) || !['assistant','user'].includes(input.role) || typeof input.body !== 'string' ||
          !input.body.trim() || input.body.length > 2000) throw Error('Choose a turn and enter a note of up to 2,000 characters.');
      conn.prepare('INSERT OR IGNORE INTO notes(account,thread,id,turn,role,body,created) VALUES (?,?,?,?,?,?,?)')
        .run(scope,thread,input.id,input.turn,input.role,input.body.trim(),Date.now());
    } else if (op === 'done' && typeof input.done === 'boolean') {
      conn.prepare('UPDATE notes SET done=? WHERE account=? AND thread=? AND id=?').run(Number(input.done),scope,thread,input.id);
    } else throw Error('Unknown review action.');
    return notes(thread,{},scope);
  }
  ipcMain.handle('local-chat-review:request', request);
})();
