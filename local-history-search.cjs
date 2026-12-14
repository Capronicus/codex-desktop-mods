// Appended to Electron main. Each process builds its own temporary search index on demand.
;(() => {
  function makeFileEvidence() {
    const path=require('node:path'), fs=require('node:fs/promises');
    const {execFile}=require('node:child_process'), {promisify}=require('node:util');
    const git=promisify(execFile), roots=new Map();
    // Git determines the checkout, including linked worktrees and submodules.
    // Deleted/renamed paths use their nearest surviving ancestor.
    async function canonical(input) {
      if(typeof input!=='string' || !path.isAbsolute(input) || input.includes('\0')) return null;
      const tail=[];
      let base=path.normalize(input);
      for (;;) {
        try { return path.join(await fs.realpath(base),...tail.reverse()); }
        catch(e) {
          if (!['ENOENT','ENOTDIR'].includes(e.code)) return null;
          // A broken symlink cannot identify a canonical target.
          if((await fs.lstat(base).catch(()=>null))?.isSymbolicLink())return null;
          const parent=path.dirname(base); if(parent===base) return null;
          tail.push(path.basename(base)); base=parent;
        }
      }
    }
    async function worktree(dir) {
      if (!dir || !path.isAbsolute(dir))return null;
      const cached=roots.get(dir); if(cached && cached.until>Date.now())return cached.root;
      let here=dir;
      while(!(await fs.stat(path.join(here,'.git')).catch(()=>null))) {
        const up=path.dirname(here);if(up===here){here=null;break;}here=up;
      }
      let root=null;
      if(here) {
        try {
          const {stdout}=await git('git',['-C',here,'rev-parse','--show-toplevel'],{timeout:3000,maxBuffer:16384,windowsHide:true});
          root=await fs.realpath(stdout.trimEnd());
        } catch { /* Moved checkout, bare repository or Git unavailable. */ }
      }
      roots.set(dir,{root,until:Date.now()+30000}); if(roots.size>4096)roots.delete(roots.keys().next().value);
      return root;
    }
    async function fileLocation(raw,cwd) {
      if(!raw || typeof raw!=='string' || raw.length>4096 || raw.includes('\0')) return null;
      let file=path.isAbsolute(raw)?raw:cwd&&path.isAbsolute(cwd)?path.resolve(cwd,raw):null;
      if(!file) return {file:raw,worktree:null};
      file=await canonical(file);
      if(!file) return {file:raw,worktree:null};
      const root=await worktree(path.dirname(file));
      if(!root) return {file,worktree:null};
      const relative=path.relative(root,file);
      if(!relative || relative==='..' || relative.startsWith('..'+path.sep) || path.isAbsolute(relative))return {file,worktree:null};
      return {file:relative.split(path.sep).join('/'),worktree:root};
    }
    function mentions(text) {
      const out=new Set();
      const add=s=>{if(s && s.length<4096 && !/^[a-z][a-z\d+.-]*:\/\//i.test(s))out.add(s);};
      let bare=text.replace(/\[[^\]\n]*\]\((?:<([^>\n]+)>|([^()\n]+))\)/g,(_,a,b)=>{
        const file=(a||b).replace(/^file:\/\//i,'').split(/#(?:L\d+)/)[0];
        if(file.includes('/')||file.includes('\\')||/\.[\w]{1,10}$/.test(file))add(file);return ' ';
      }).replace(/(?:https?|app|codex):\/\/[^\s`<>]+/gi,' ');
      bare=bare.replace(/`([^`\r\n]+)`/g,(all,s)=>{
        if(!/[<>{};=|]/.test(s) && (/^(?:[a-zA-Z]:[\\/]|\.{0,2}[\\/]|[\w.@-]+[\\/]).*\.[\w]{1,10}(?::\d+)?$/.test(s)||/^\.[\w.-]+$/.test(s))){add(s);return ' ';}return all;
      });
      const re=/(?:^|[\s(`'"])((?:[\w.@~+:-]+[\\/]|[\\/])*(?:[\w@+.-]+\.[a-z][a-z\d]{0,10}|Dockerfile|Makefile|\.gitignore)(?::\d+(?::\d+)?)?)(?=$|[\s)\],;.!?`'"])/gi;
      for(const m of bare.matchAll(re))add(m[1]);
      return [...out];
    }
    function edits(change) {
      const list=[];
      for(const [key,desc] of Object.entries(change||{})) {
        if(!desc || typeof desc!=='object')continue;
        const raw=Array.isArray(change)?desc.path:key;
        const type=typeof desc.kind==='string'?desc.kind:desc.kind?.type??desc.type;
        const dest=desc.move_path??desc.movePath??desc.kind?.move_path??desc.kind?.movePath;
        if(typeof raw!=='string' || !['add','update','delete'].includes(type))continue;
        if(dest && type==='update'){list.push(['Renamed from',raw],['Renamed to',dest]);}
        else list.push([{add:'Added',update:'Edited',delete:'Deleted'}[type],raw]);
      }
      return list;
    }
    function identity(worktree,file) {
      if(!worktree || !file)return null;
      return JSON.stringify(process.platform==='win32'?[worktree.toLowerCase(),file.toLowerCase()]:[worktree,file]);
    }
    return {canonical,worktree,fileLocation,identity,mentions,edits};
  }

  function makeHistoryReader() {
    const evidence=makeFileEvidence();
    const fs = require('node:fs/promises'), native = require('node:fs');
    const path = require('node:path'), zlib = require('node:zlib');
    const {pipeline} = require('node:stream/promises');
    const home = path.resolve(process.env.CODEX_HOME || path.join(require('node:os').homedir(), '.codex'));
    const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
    const filename = /^rollout-.*-([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\.jsonl(?:\.zst)?$/i;
    const roots = ['sessions', 'archived_sessions'];
    let snapshot, expires = 0;

    function projectAt(paths,cwd) {
      if(!cwd || !path.isAbsolute(cwd))return null;
      let nearest=-1, selected=null;
      for(const [root,id] of paths){
        const relative=path.relative(root,cwd);
        if(relative==='..' || relative.startsWith('..'+path.sep) || path.isAbsolute(relative))continue;
        if(root.length>nearest){nearest=root.length;selected=id;}
      }
      return selected;
    }
    async function metadata() {
      let db, state = {};
      try {
        state = JSON.parse(await fs.readFile(path.join(home,'.codex-global-state.json'),'utf8'));
      } catch { /* Optional on a fresh desktop. */ }
      const projects = new Map(), keys = new Map(), paths = new Map(), result = new Map();
      for (const [key, project] of Object.entries(state?.['local-projects'] || {})) {
        const name = project?.name || project?.label || (project?.rootPaths?.[0] && path.basename(project.rootPaths[0]));
        if (typeof name !== 'string') continue;
        for (const id of [key,project.chatGptBacking?.projectId,...(project.rootPaths||[])]) projects.set(id,name);
        for (const root of project.rootPaths || []) {
          if (typeof root === 'string' && path.isAbsolute(root)) paths.set(path.resolve(root), key);
        }
        const alias = state['app-server-project-id-by-legacy-project-id-by-host']?.['local:'+home]?.[key];
        if (alias) {projects.set(alias,name);keys.set(alias,key);}
      }
      try {
        const {DatabaseSync} = require('node:sqlite');
        db = new DatabaseSync(path.join(home,'state_5.sqlite'), {readOnly:true});
        const fields = new Set(db.prepare('PRAGMA table_info(threads)').all().map(r=>r.name));
        const select = ['id','name','title','cwd','project_id','archived','updated_at_ms','updated_at'].filter(f=>fields.has(f));
        for (const row of db.prepare('SELECT '+select.join(',')+' FROM threads').iterate()) {
          const assigned=state['thread-project-assignments']?.[row.id]?.projectId || row.project_id;
          const projectId=keys.get(assigned)||assigned||projectAt(paths,row.cwd)||null;
          if (uuid.test(row.id)) result.set(row.id, {
            projectId,cwd:row.cwd,
            title:String(row.name || row.title || '').slice(0,300),
            project:String(projects.get(state['thread-project-assignments']?.[row.id]?.projectId) ||
              projects.get(projectId) || projects.get(row.cwd) || (row.cwd && path.basename(row.cwd)) || '').slice(0,200),
            archived:!!row.archived, updated:Number(row.updated_at_ms || (row.updated_at||0)*1000)
          });
        }
      } catch { /* The rollouts also work without a thread catalogue. */ }
      finally { db?.close(); }
      return {result,keys,paths,projects};
    }

    async function discover() {
      const root = await fs.realpath(home), meta = await metadata(), byId = new Map();
      async function walk(dir, archived) {
        let entries;
        try { entries = await fs.readdir(dir,{withFileTypes:true}); }
        catch (e) { if (e.code==='ENOENT') return; throw e; }
        for (const ent of entries) {
          const location = path.join(dir,ent.name);
          if (ent.isDirectory()) { await walk(location,archived); continue; }
          const id = ent.isFile() && filename.exec(ent.name)?.[1];
          if (!id) continue;
          const stat = await fs.stat(location,{bigint:true}).catch(()=>null);
          if (!stat?.isFile()) continue;
          const info = meta.result.get(id), mtime = Number(stat.mtimeMs);
          const entry = {thread:id,projectId:info?.projectId,cwd:info?.cwd,projectRoots:meta.paths,projectNames:meta.projects,projectKeys:meta.keys,title:info?.title || '',project:info?.project || '',archived:archived || !!info?.archived,
            date:new Date(info?.updated || mtime).toISOString(),location,root,mtime,
            version:[location,stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')};
          const old = byId.get(id);
          // Compression sometimes briefly leaves both forms in place.
          if (!old || old.mtime < mtime || (old.mtime===mtime && old.location > location)) byId.set(id,entry);
        }
      }
      for (const [i,dir] of roots.entries()) {
        const location = path.join(root,dir);
        if ((await fs.lstat(location).catch(()=>null))?.isDirectory()) await walk(location,i===1);
      }
      return byId;
    }
    async function files(refresh=false) {
      if (refresh || !snapshot || Date.now() >= expires) {
        expires = Date.now()+3000;
        snapshot = discover().catch(e=>{snapshot=null; throw e;});
      }
      return snapshot;
    }
    async function lines(entry, callback, firstOnly=false) {
      const location = await fs.realpath(entry.location);
      if (location !== entry.location || !roots.includes(path.relative(entry.root,location).split(path.sep)[0])
          || filename.exec(path.basename(location))?.[1]!==entry.thread) throw Error('History moved.');
      const handle = await fs.open(location, native.constants.O_RDONLY | (native.constants.O_NOFOLLOW || 0));
      // Set a ceiling on individual records. Tool output and images can be enormous.
      const cap = 16*1024*1024;
      let raw, stream, job;
      try {
        const st = await handle.stat();
        if (!st.isFile() || !st.size) return;
        raw = handle.createReadStream({autoClose:false,start:0,end:st.size-1});
        stream = raw;
        if (location.endsWith('.zst')) {
          stream = zlib.createZstdDecompress();
          job = pipeline(raw,stream).catch(e=>{if (!firstOnly) throw e;});
          job.catch(()=>{});
        }
        let parts=[], length=0;
        for await (const chunk of stream) {
          let start=0;
          while (start<chunk.length) {
            const nl=chunk.indexOf(10,start), end=nl===-1?chunk.length:nl;
            length += end-start;
            if (length<=cap) parts.push(chunk.subarray(start,end)); else parts=[];
            if (nl===-1) break;
            if (length && length<=cap) callback(parts.length===1?parts[0]:Buffer.concat(parts,length));
            if (firstOnly) return;
            start=nl+1;length=0;parts=[];
          }
        }
        if (length && length<=cap) callback(Buffer.concat(parts,length));
        if (job) await job;
      } finally { stream?.destroy();raw?.destroy(); if (job) await job.catch(()=>{});await handle.close(); }
    }

    function iso(stamp) {const at=typeof stamp==='number'?stamp:Date.parse(stamp);return Number.isFinite(at)?new Date(at).toISOString():null;}
    function header(record,entry) {
      if (record.type!=='session_meta' || record.payload?.id!==entry.thread) return null;
      return uuid.test(record.payload.forked_from_id) ? record.payload.forked_from_id : null;
    }
    function displayText(text) {
      // The rich-text composer escapes periods in filenames when serializing
      // plain prose to Markdown. Code spans and fenced examples stay literal.
      if (!text.includes('\\.')) return text;
      let fence = '', inline = 0;
      return text.split('\n').map(line => {
        const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
        if (fence) {
          if (marker?.[0] === fence[0] && marker.length >= fence.length && !line.trim().slice(marker.length)) fence = '';
          return line;
        }
        if (marker) { fence = marker; inline = 0; return line; }
        return line.replace(/`+|([\w-])\\\.(?=[\w-])/g, (token, before) => {
          if (before) return inline ? token : before + '.';
          if (!inline || inline === token.length) inline = inline ? 0 : token.length;
          return token;
        });
      }).join('\n');
    }
    async function read(entry) {
      let current=null, fork=null, project=entry.project, projectId=entry.projectId, cwd=entry.cwd, checkout=cwd, first='';
      const requests=new Map();
      const turns=new Map();
      function turn(id) {
        if (!turns.has(id)) turns.set(id,{turn:id,cwd,records:[],actions:[],questions:new Map(),date:null,startedAt:null,closedAt:null,completedAt:null,status:null});
        return turns.get(id);
      }
      await lines(entry,bytes=>{
        const prefix = bytes.subarray(0,768).toString();
        if (!/"type"\s*:\s*"(?:session_meta|turn_context|event_msg|response_item)"/.test(prefix)) return;
        // Avoid parsing tool arguments/results, developer content, reasoning and token accounting.
        if (!/"type"\s*:\s*"(?:session_meta|turn_context|task_started|task_complete|turn_aborted|turn_failed|patch_apply_end|exec_command_end|user_message|agent_message|item_completed|request_user_input|function_call|function_call_output|message)"/.test(prefix)) return;
        if (/"type"\s*:\s*"function_call_output"/.test(prefix) && !requests.size) return;
        if (/"type"\s*:\s*"function_call"/.test(prefix) && !bytes.includes('request_user_input')) return;
        let row;
        try {row=JSON.parse(bytes.toString());} catch {return;}
        const p=row?.payload;
        if (!p || typeof p!=='object') return;
        if (row.type==='session_meta') {
          fork=header(row,entry);
          if (typeof p.cwd==='string' && path.isAbsolute(p.cwd)) cwd=checkout=p.cwd;
          if(!projectId && cwd)projectId=projectAt(entry.projectRoots,cwd);
          if(!project)project=entry.projectNames?.get(projectId) || (cwd && path.basename(cwd)) || '';
          return;
        }
        const event=row.type==='event_msg';
        if (row.type==='turn_context' || (event && p.type==='task_started')) {
          current=uuid.test(p.turn_id)?p.turn_id:null;
          if(current) {
            const target=turn(current), date=iso(row.timestamp);
            target.startedAt??=date;target.date??=date;target.status??='running';
            if(p.thread_id===entry.thread)target.direct=true;
            if(row.type==='turn_context' && typeof p.cwd==='string' && path.isAbsolute(p.cwd))target.cwd=cwd=p.cwd;
          }
          return;
        }
        const eventTurn=uuid.test(p.turn_id)?p.turn_id:current;
        const targetGroup=eventTurn?turn(eventTurn):null;
        if(targetGroup && p.thread_id===entry.thread)targetGroup.direct=true;
        const date=iso(p.completed_at_ms)||iso(row.timestamp);
        if(event && targetGroup && ['task_complete','turn_aborted','turn_failed'].includes(p.type)){
          targetGroup.closedAt=date;targetGroup.date=date;targetGroup.questions.clear();
          targetGroup.status=p.type==='task_complete'?'completed':p.type==='turn_aborted'?'interrupted':'failed';
          if(targetGroup.status==='completed')targetGroup.completedAt=date;
          return;
        }
        if(targetGroup && (row.type==='response_item' && p.type==='function_call' && p.name==='request_user_input' ||
            event && p.type==='request_user_input')) {
          let args=p;if(typeof p.arguments==='string'){try{args=JSON.parse(p.arguments);}catch{return;}}
          const questions=args.questions;
          const id=p.call_id||p.id;
          if(id && Array.isArray(questions) && typeof questions[0]?.question==='string'){
            targetGroup.questions.set(id,{text:questions[0].question.slice(0,300),date,item:null});requests.set(id,targetGroup);
          }
          return;
        }
        if(row.type==='response_item' && p.type==='function_call_output'){
          requests.get(p.call_id)?.questions.delete(p.call_id);requests.delete(p.call_id);return;
        }
        if(event && targetGroup && (!p.thread_id || p.thread_id===entry.thread)){
          const item=p.item, completed=p.type==='item_completed', id=item?.id||p.call_id||date;
          let changes=null;
          if(completed && ['FileChange','fileChange'].includes(item?.type) && item.status==='completed') changes=item.changes;
          else if(p.type==='patch_apply_end' && p.success===true && (!p.status||p.status==='completed')) changes=p.changes;
          if(changes){
            for(const [action,file] of evidence.edits(changes))
              targetGroup.actions.push({id,kind:'edit',direct:p.thread_id===entry.thread,action,path:file,cwd:typeof item?.cwd==='string'?item.cwd:cwd,date,item:item?.id||null});
            return;
          }
          // Preserve terminal tool outcomes as facts. A command line alone
          // cannot demonstrate which files it changed.
          const command=completed && item?.type==='CommandExecution'?item:p.type==='exec_command_end'?p:null;
          if(command && (command.status==='completed'||command.status==='failed'||Number.isInteger(command.exit_code))) {
            const success=command.status!=='failed' && (command.exit_code===0 || command.exit_code==null && command.status==='completed');
            targetGroup.actions.push({id,kind:'command',action:success?'Ran a command':'Command failed',date,item:command.id||null});
            return;
          }
          if(completed && item?.type==='McpToolCall' && ['completed','failed'].includes(item.status)){
            const name=typeof item.tool==='string' && /^[\w.-]{1,100}$/.test(item.tool)?item.tool:'tool';
            targetGroup.actions.push({id,kind:'tool',action:(item.status==='completed'?'Used ':'Failed to run ')+name,date,item:item.id||null});return;
          }
        }
        let role, text, item=null, canonical=false;
        const join=(content,types)=>Array.isArray(content)?content.filter(v=>v && types.includes(v.type) && typeof v.text==='string').map(v=>v.text).join('\n'):'';
        if (event && ['user_message','agent_message'].includes(p.type)) {
          role=p.type==='user_message'?'user':'assistant';text=p.message;canonical=true;
        } else if (event && p.type==='item_completed' && ['UserMessage','AgentMessage'].includes(p.item?.type)) {
          role=p.item.type==='UserMessage'?'user':'assistant';item=p.item.id;
          text=join(p.item.content,['text','Text','input_text','output_text']);canonical=true;
        } else if (row.type==='response_item' && p.type==='message' && ['user','assistant'].includes(p.role)) {
          role=p.role;item=p.id;text=join(p.content,role==='user'?['input_text','text']:['output_text','text']);
        } else return;
        if (typeof text!=='string' || !text.trim()) return;
        text=displayText(text);
        const responseTurn=p.internal_chat_message_metadata_passthrough?.turn_id;
        const target=uuid.test(p.turn_id)?p.turn_id:uuid.test(responseTurn)?responseTurn:current;
        const at=Date.parse(row.timestamp);
        turn(target).records.push({role,text,date:Number.isFinite(at)?new Date(at).toISOString():entry.date,
          item:typeof item==='string'?item.slice(0,180):null,canonical});
      });
      const resolved=new Map();
      const result=[];
      for(const group of turns.values()) {
        const hasUser=group.records.some(r=>r.canonical && r.role==='user');
        const seen=new Map(), messages=[];
        for(const rec of group.records) {
          if(rec.role==='user' && !rec.canonical && (hasUser || /^\s*<(?:environment_context|INSTRUCTIONS|permissions instructions|subagent_notification|system-reminder|user_instructions)\b/i.test(rec.text))) continue;
          const key=rec.role+'\0'+rec.text;
          if(seen.has(key)) {
            const existing=seen.get(key);
            if(!existing.item && rec.item) existing.item=rec.item;
            continue;
          }
          const msg={role:rec.role,text:rec.text,item:rec.item,date:rec.date};
          seen.set(key,msg);messages.push(msg);
          if (!first && msg.role==='user') first=msg.text.replace(/\s+/g,' ').trim().slice(0,100);
        }
        const actions=[], unique = new Set();
        for(const action of group.actions) {
          let data=action;
          if(action.kind==='edit') {
            const key=JSON.stringify([action.path,action.cwd]);
            if(!resolved.has(key))resolved.set(key,await evidence.fileLocation(action.path,action.cwd));
            const loc=resolved.get(key); if(!loc)continue;
            const {cwd,path:raw,...rest}=action; data={...rest,...loc};
          }
          const key=JSON.stringify([data.id,data.kind,data.file,data.action]);
          if(unique.has(key))continue;unique.add(key);actions.push(data);
        }
        const date=[group.date,...messages.map(m=>m.date),...actions.map(a=>a.date)].filter(Boolean).sort().at(-1)||null;
        result.push({turn:group.turn,cwd:group.cwd,messages,actions,date,direct:!!group.direct,startedAt:group.startedAt,closedAt:group.closedAt,
          status:group.status,completedAt:group.completedAt,question:[...group.questions.values()].at(-1)||null});
      }
      return {thread:entry.thread,cwd:checkout,fork,turns:result,project,projectId,worktree:await evidence.worktree(await evidence.canonical(checkout)),title:entry.title || first || 'Untitled chat'};
    }
    const info=({thread,title,project,projectId,date,archived})=>({thread,title,project,projectId,date,archived});
    return {files,read,
      async listThreads(){return [...(await files()).values()].map(info);},
      async readThread(id){const entry=uuid.test(id) && (await files()).get(id);return entry?read(entry):null;},
      async readFork(id){const entry=uuid.test(id) && (await files()).get(id);let parent=null;
        if(entry) await lines(entry,bytes=>{try{parent=header(JSON.parse(bytes.toString()),entry);}catch{}},true);
        return parent;}
    };
  }

  function historyWorker() {
    const {parentPort} = require('node:worker_threads');
    const {DatabaseSync} = require('node:sqlite');
    const {randomUUID} = require('node:crypto');
    const reader=makeHistoryReader(), db=new DatabaseSync(''); // Disposable, private SQLite database per running process.
    const fileTools=makeFileEvidence();
    db.exec(`
      CREATE TABLE messages (thread TEXT, ord INTEGER, turn TEXT, item TEXT, role TEXT, date TEXT, text TEXT, folded TEXT, PRIMARY KEY(thread,ord)) WITHOUT ROWID;
      CREATE TABLE paths (thread TEXT, ord INTEGER, mode TEXT, turn TEXT, item TEXT, role TEXT, date TEXT, text TEXT, file TEXT, worktree TEXT, folded TEXT, direct INTEGER, identity TEXT, PRIMARY KEY(thread,ord)) WITHOUT ROWID;
      CREATE TABLE turns (thread TEXT, ord INTEGER, id TEXT, date TEXT, start TEXT, waiting INTEGER, direct INTEGER, data TEXT, PRIMARY KEY(thread,ord)) WITHOUT ROWID;
      CREATE INDEX turn_id ON turns(thread,id);`);
    const insert=db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?)');
    const pathInsert=db.prepare('INSERT INTO paths VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const turnInsert=db.prepare('INSERT INTO turns VALUES (?,?,?,?,?,?,?,?)');
    const remove=['messages','paths','turns'].map(name=>db.prepare('DELETE FROM '+name+' WHERE thread=?'));
    function drop(id){for(const stmt of remove)stmt.run(id);}
    const lookup=db.prepare('SELECT ord,turn,item,role,date,text,instr(folded,?) AS hit FROM messages WHERE thread=? AND ord<? AND instr(folded,?)>0 ORDER BY ord DESC LIMIT ?');
    const pathLookup=db.prepare(`SELECT ord,turn,item,role,date,text,file,worktree FROM paths
      WHERE thread=? AND ord<? AND mode=? AND instr(folded,?)>0 AND
        (mode!='edited' OR direct=1 OR (? AND NOT EXISTS(
          SELECT 1 FROM turns parent WHERE parent.thread=? AND parent.id=paths.turn)))
      ORDER BY ord DESC LIMIT ?`);
    // An edit can be older than the chat's most recent activity. Collect exact
    // path matches before paginating, so order is always by edit timestamp.
    db.exec(`CREATE INDEX exact_edits ON paths(thread,identity) WHERE mode='edited';
      CREATE TEMP TABLE file_hits (client INTEGER, thread TEXT, ord INTEGER, turn TEXT, date TEXT, title TEXT,
        project TEXT, archived INTEGER, label TEXT, PRIMARY KEY(client,thread,ord)) WITHOUT ROWID;
      CREATE INDEX file_hits_time ON file_hits(client,date DESC,thread,ord DESC)`);
    const clearHits=db.prepare('DELETE FROM file_hits WHERE client=?');
    const collectHits=db.prepare(`INSERT INTO file_hits
      SELECT ?,thread,ord,turn,date,?,?,?,text FROM paths WHERE thread=? AND mode='edited' AND identity=? AND
      (direct=1 OR (? AND NOT EXISTS(SELECT 1 FROM turns parent WHERE parent.thread=? AND parent.id=paths.turn)))`);
    const readHits=db.prepare(`SELECT thread,turn,date,title,project,archived,label FROM file_hits WHERE client=?
      ORDER BY date DESC,thread,ord DESC LIMIT ? OFFSET ?`);
    const turnCwd=db.prepare("SELECT json_extract(data,'$.cwd') AS cwd FROM turns WHERE thread=? AND id=?");
    const fileSessions=new Map();
    const versions=new Map(), sessions=new Map(), evidenceSessions=new Map(), limit=30;
    async function load(entry) {
      const prev=versions.get(entry.thread);
      const version=JSON.stringify([entry.version,entry.title,entry.projectId,entry.project]);
      if(prev?.version===version) return prev;
      const parsed=await reader.read(entry);
      db.exec('BEGIN');
      try {
        drop(entry.thread);
        let ord=0, fileOrd=0, turnOrd=0;
        for(const t of parsed.turns) {
          const actions=t.actions || [];
          const summary={turn:t.turn,cwd:t.cwd,date:t.date,status:t.status,startedAt:t.startedAt,closedAt:t.closedAt,completedAt:t.completedAt,
            needsInput:!!t.question,question:t.question,actions,
            prompt:(t.messages.find(m=>m.role==='user')?.text || '').slice(0,650),
            reply:(t.messages.findLast(m=>m.role==='assistant')?.text || '').slice(0,950)};
          if(t.turn)turnInsert.run(entry.thread,++turnOrd,t.turn,t.date,t.startedAt||t.messages[0]?.date||t.actions[0]?.date||t.date,Number(!!t.question),Number(t.direct),JSON.stringify(summary));
          for(const m of t.messages) {
            const body=m.text.replace(/\s+/gu,' ').trim();
            insert.run(entry.thread,++ord,t.turn,m.item,m.role,m.date,body,body.toLowerCase());
            for (const file of fileTools.mentions(m.text)) {
              const i=body.indexOf(file), start=Math.max(0,i-55);
              const snippet=i<0?file:body.slice(start,i+Math.min(file.length,180)+50);
              pathInsert.run(entry.thread,++fileOrd,'mentioned',t.turn,m.item,m.role,m.date,snippet,file,null,file.replaceAll('\\','/').toLowerCase(),0,null);
            }
          }
          for (const action of actions) if(action.kind==='edit') {
            pathInsert.run(entry.thread,++fileOrd,'edited',t.turn,null,'assistant',action.date,action.action+' '+action.file,
              action.file,action.worktree,(action.worktree?require('node:path').resolve(action.worktree,action.file):action.file).replaceAll('\\','/').toLowerCase(),Number(!!action.direct),fileTools.identity(action.worktree,action.file));
          }
        }
        db.exec('COMMIT');
      } catch(e){db.exec('ROLLBACK');throw e;}
      const cached={version,cwd:parsed.cwd,title:parsed.title,project:parsed.project,projectId:parsed.projectId,worktree:parsed.worktree,fork:parsed.fork};
      versions.set(entry.thread,cached);
      return cached;
    }
    async function resolveProject(files,thread,project) {
      if(project) return files.values().next().value?.projectKeys?.get(project) || project;
      const entry=files.get(thread);
      if(!entry)return null;
      return entry.projectId || (await load(entry)).projectId;
    }
    function ordered(files) {
      return [...files.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.thread.localeCompare(b.thread));
    }
    async function search({client,query,cursor,options}) {
      const signature=JSON.stringify([query,options]);
      let state=sessions.get(client);
      if(!cursor) {
        const files=await reader.files();
        const projectId=options.projectOnly?await resolveProject(files,options.thread,options.project):null;
        if(options.projectOnly && !projectId) return {results:[],cursor:null,scanning:false,skipped:0,projectUnavailable:true};
        const entries=ordered(files).filter(e=>!projectId || !e.projectId || e.projectId===projectId);
        for (const thread of versions.keys()) if (!files.has(thread)) {drop(thread);versions.delete(thread);}
        state={signature,projectId,cursor:randomUUID(),entries,index:0,before:Number.MAX_SAFE_INTEGER,skipped:0};
        sessions.set(client,state);
      } else if (!state || state.signature!==signature || cursor!==state.cursor) throw Error('The search expired. Search again.');
      const results=[], stop=Date.now()+220;
      while(state.index<state.entries.length && results.length<limit) {
        const entry=state.entries[state.index], need=limit-results.length;
        try {
          const meta=await load(entry);
          const parent=options.mode==='edited' && meta.fork ? (await reader.files()).get(meta.fork) : null;
          if(parent)await load(parent);
          let hits=[];
          if(!state.projectId || meta.projectId===state.projectId)
            hits=options.mode==='text'?lookup.all(query,entry.thread,state.before,query,need):
              pathLookup.all(entry.thread,state.before,options.mode,query.replaceAll('\\','/'),Number(!meta.fork||!!parent),parent?.thread||'',need);
          for (const m of hits) {
            let snippet=m.text;
            if(options.mode==='text'){
              const chars=Array.from(m.text), at=m.hit-1, from=Math.max(0,at-65), to=Math.min(chars.length,at+Math.max(95,Array.from(query).length+45));
              snippet=(from?'…':'')+chars.slice(from,to).join('')+(to<chars.length?'…':'');
            }
            results.push({thread:entry.thread,turn:m.turn,item:m.item,role:m.role,date:m.date,title:meta.title,project:meta.project,
              projectId:meta.projectId,archived:entry.archived,snippet,file:m.file,worktree:m.worktree,match:options.mode});
          }
          if(hits.length===need){state.before=hits.at(-1).ord;break;}
        } catch {state.skipped++;}
        state.index++;state.before=Number.MAX_SAFE_INTEGER;
        if(Date.now()>=stop)break;
      }
      const more=state.index<state.entries.length;
      if(!more)sessions.delete(client);else state.cursor=randomUUID();
      return {results,cursor:more?state.cursor:null,scanning:more && results.length<limit,skipped:state.skipped};
    }
    const evidenceRows=db.prepare(`SELECT ord,data FROM turns t WHERE thread=? AND ord>? AND
      (date>=? OR waiting=1) AND start<=? AND (? OR direct=1) AND
      NOT EXISTS(SELECT 1 FROM turns parent WHERE parent.thread=? AND parent.id=t.id) ORDER BY ord LIMIT ?`);
    const latestTurn=db.prepare(`SELECT ord,data FROM turns t WHERE thread=? AND (? OR direct=1) AND
      NOT EXISTS(SELECT 1 FROM turns parent WHERE parent.thread=? AND parent.id=t.id) ORDER BY ord DESC LIMIT 1`);
    async function projectEvidence(request) {
      const {cursor,refresh,...scope}=request;
      const signature=JSON.stringify(scope);
      const files=await reader.files(!cursor && refresh===true);
      let state;
      if(cursor){
        state=evidenceSessions.get(cursor);evidenceSessions.delete(cursor);
        if(!state || signature!==state.signature)throw Error('Project history changed. Refresh it.');
      }else{
        const projectId=await resolveProject(files,scope.thread,scope.project);
        if(!projectId && !scope.threads?.length)return {threads:[],skipped:0,cursor:null};
        const ids=scope.threads && new Set(scope.threads);
        const entries=ordered(files).filter(e=>(!ids || ids.has(e.thread)) && (!projectId || !e.projectId || e.projectId===projectId));
        state={signature,projectId,entries,index:0,after:0,skipped:0};
      }
      const threads=[], stop=Date.now()+200;
      let remaining=100;
      while(state.index<state.entries.length && remaining>0) {
        const entry=state.entries[state.index];
        try{
          const meta=await load(entry);
          if(!state.projectId || meta.projectId===state.projectId) {
            const parent=meta.fork && files.get(meta.fork);
            if(parent)await load(parent);
            const orphan=!!meta.fork && !parent;
            const rows=scope.latest?latestTurn.all(entry.thread,Number(!orphan),parent?.thread||''):evidenceRows.all(
              entry.thread,state.after,scope.since || '',scope.until || '9999',Number(!orphan),parent?.thread||'',remaining+1);
            const page=rows.slice(0,remaining);
            if(page.length)threads.push({thread:entry.thread,title:meta.title,project:meta.project,projectId:meta.projectId,worktree:meta.worktree,turns:page.map(r=>{
              const turn=JSON.parse(r.data);
              if(orphan)turn.actions=turn.actions.filter(a=>a.kind!=='edit' || a.direct);
              return turn;
            })});
            remaining-=page.length;
            if(rows.length>page.length){state.after=page.at(-1).ord;break;}
          }
        }catch{state.skipped++;}
        state.index++;state.after=0;
        if(Date.now()>=stop)break;
      }
      let next=null;
      if(state.index<state.entries.length){
        next=randomUUID();evidenceSessions.set(next,state);
        if(evidenceSessions.size>128)evidenceSessions.delete(evidenceSessions.keys().next().value);
      }
      return {project:state.projectId,threads,skipped:state.skipped,cursor:next};
    }
    function localReference(value) {
      let ref=value.trim();
      if(/^file:/i.test(ref)) {
        try { ref=require('node:url').fileURLToPath(new URL(ref)); }
        catch { return null; }
      } else if (/^[a-z][a-z\d+.\-]*:\/\//i.test(ref)) return null;
      else if (/^[a-z][a-z\d+.\-]*:/i.test(ref) && !/^[a-z]:[\\/]/i.test(ref) &&
                 !/^.+:\d+(?::\d+)?$/.test(ref)) return null;
      ref=ref.replace(/#L\d+(?:C\d+)?(?:-L?\d+(?:C\d+)?)?$/i,'').replace(/:\d+(?::\d+)?$/,'');
      return ref && !ref.includes('\0') ? ref : null;
    }
    async function fileHistory({client,fileRequest}) {
      const {thread,turn,path:reference,cursor}=fileRequest;
      const signature=JSON.stringify([thread,turn,reference]);
      let state=fileSessions.get(client);
      if(!cursor){
        clearHits.run(client);fileSessions.delete(client);
        const files=await reader.files(), entry=files.get(thread), ref=localReference(reference);
        const meta=entry && await load(entry);
        const cwd=turn && turnCwd.get(thread,turn)?.cwd || meta?.cwd;
        const resolved=ref && await fileTools.fileLocation(ref,cwd);
        if(!resolved?.worktree) return {file:ref??reference,worktree:null,rows:[],cursor:null,scanning:false,skipped:0};
        state={signature,entries:[...files.values()],files,index:0,offset:0,skipped:0,...resolved};
        state.identity=fileTools.identity(state.worktree,state.file);
        fileSessions.set(client,state);
      }else if(!state || signature!==state.signature || cursor!==state.cursor)throw Error('File history changed. Reopen it.');
      const stop=Date.now()+200;
      while(state.index<state.entries.length){
        const entry=state.entries[state.index++];
        try {
          const meta=await load(entry), parent=meta.fork && state.files.get(meta.fork);
          if(parent)await load(parent);
          collectHits.run(client,meta.title,meta.project,Number(entry.archived),entry.thread,state.identity,
            Number(!meta.fork||!!parent),parent?.thread||'');
        }catch{state.skipped++;}
        if(Date.now()>=stop)break;
      }
      const scanning=state.index<state.entries.length;
      const hits=scanning?[]:readHits.all(client,limit+1,state.offset);
      const rows=hits.slice(0,limit).map(({archived,...row})=>({...row,archived:!!archived}));
      state.offset+=rows.length;
      const more=scanning || hits.length>limit;
      state.cursor=more?randomUUID():null;
      if(!more){clearHits.run(client);fileSessions.delete(client);}
      return {file:state.file,worktree:state.worktree,rows,scanning,cursor:state.cursor,skipped:state.skipped};
    }
    // Serialize worker tasks. The database and cursors are process-private.
    let queue=Promise.resolve();
    parentPort.on('message',m=>{queue=queue.then(async()=>{
      if(m.close){sessions.delete(m.client);fileSessions.delete(m.client);clearHits.run(m.client);return;}
      try {parentPort.postMessage({id:m.id,value:m.fileRequest?await fileHistory(m):m.evidence?await projectEvidence(m.evidence):await search(m)});}
      catch {parentPort.postMessage({id:m.id,error:'Local history search could not finish. Search again.'});}
    });});
  }

  const {ipcMain}=require('electron'), {Worker}=require('node:worker_threads');
  const reader=makeHistoryReader();
  globalThis[Symbol.for('codex.mods.history')]=reader;
  let worker, serial=0;
  const pending=new Map(), clients=new WeakSet();
  function service(){
    if(worker) return worker;
    const next=new Worker(makeFileEvidence.toString()+'\n'+makeHistoryReader.toString()+'\n('+historyWorker.toString()+')();',{eval:true});
    worker=next;
    next.on('message',m=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);if(!pending.size)next.unref();if(m.error)p.reject(Error(m.error));else p.resolve(m.value);});
    function stopped(){if(worker!==next)return;worker=null;for(const p of pending.values())p.reject(Error('History search stopped. Search again.'));pending.clear();}
    next.on('error',stopped);next.on('exit',stopped);next.unref();
    return next;
  }
  function send(payload) {
    const id=++serial,w=service();
    return new Promise((resolve,reject)=>{pending.set(id,{client:payload.client,search:!!payload.query,resolve,reject});
      try {w.ref();w.postMessage({id,...payload});}
      catch(e){pending.delete(id);reject(e);}
    });
  }
  const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
  reader.evidence=async raw=>{
    const project=typeof raw?.project==='string' && raw.project.length<=300?raw.project:null;
    const threads=Array.isArray(raw?.threads)?[...new Set(raw.threads.filter(id=>typeof id==='string' && uuid.test(id)))]:null;
    const thread=uuid.test(raw?.thread)?raw.thread:null;
    if((!project && !threads?.length && !thread) || (raw?.cursor && !uuid.test(raw.cursor)))return {threads:[],cursor:null,skipped:0};
    const date=v=>v==null?null:new Date(v).toISOString();
    return send({evidence:{project,threads,thread,latest:raw?.latest===true,refresh:raw?.refresh===true,since:date(raw.since),until:date(raw.until),cursor:raw.cursor||null}});
  };
  function desktopClient(event) {
    if(!event.senderFrame || event.senderFrame!==event.sender.mainFrame || !/^app:\/\/-\/(?:index|detached-window)\.html(?:[?#]|$)/.test(event.senderFrame.url))
      throw Error('Local history requires a desktop window.');
    const sender=event.sender, client=sender.id;
    if(!clients.has(sender)){clients.add(sender);sender.once?.('destroyed',()=>worker?.postMessage({close:true,client}));}
    return client;
  }
  ipcMain.handle('local-history:file',async(event,raw)=>{
    const client=desktopClient(event);
    if(!uuid.test(raw?.thread) || raw.turn!=null && !uuid.test(raw.turn) ||
       typeof raw.path!=='string' || !raw.path.trim() || raw.path.length>4096 || /[\x00-\x1f]/.test(raw.path) ||
       raw.cursor!=null && !uuid.test(raw.cursor))throw Error('Choose a file path from a local chat.');
    return send({client,fileRequest:{thread:raw.thread,turn:raw.turn||null,path:raw.path,cursor:raw.cursor||null}});
  });
  ipcMain.handle('local-history:search',async(event,raw,cursor=null,filters={})=>{
    const client=desktopClient(event);
    if(typeof raw!=='string' || !raw.trim() || raw.length>240 || (cursor!=null && (typeof cursor!=='string' || !/^[a-f\d-]{36}$/i.test(cursor))))
      throw Error('Enter up to 240 characters.');
    if([...pending.values()].some(p=>p.client===client && p.search)) throw Error('A previous search is still finishing. Try again.');
    const options={mode:filters?.mode||'text',projectOnly:filters?.projectOnly===true,
      thread:uuid.test(filters?.thread)?filters.thread:null,
      project:typeof filters?.project==='string' && filters.project.length<=300?filters.project:null};
    if(!['text','mentioned','edited'].includes(options.mode))throw Error('Unknown history search mode.');
    return send({client,query:raw.trim().replace(/\s+/gu,' ').toLowerCase(),cursor,options});
  });
})();
