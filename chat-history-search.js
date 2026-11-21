// Added to the primary desktop renderer beside sidebar preferences.
function installLocalHistorySearch() {
  const bridge=window.localChatDetails;
  if (typeof bridge?.searchHistory!=='function' || window.__cscHistorySearch) return;
  window.__cscHistorySearch=true;
  const style=document.createElement('style');
  style.textContent=`
    .csc-history {color-scheme:inherit;color:var(--color-text-primary,CanvasText);background:var(--color-background-surface,Canvas);border:1px solid var(--color-border-subtle,#8887);border-radius:14px;padding:18px;width:min(640px,90vw);max-height:78vh;box-shadow:0 12px 50px #0005;margin:auto}
    .csc-history::backdrop{background:#0005}.csc-history header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
    .csc-history h2{font:inherit;font-size:1.05rem;font-weight:600;margin:0}.csc-history input{width:100%;border:1px solid #8888;border-radius:8px;padding:8px 10px;font:inherit}
    .csc-history .history-filters{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:8px}.csc-history select,.csc-history label{font:inherit}.csc-history label input[type=checkbox]{width:auto;margin-right:5px}.csc-history select{background:Canvas;color:CanvasText;border:1px solid #8888;border-radius:6px;padding:3px 6px}
    .csc-history button{font:inherit;color:inherit;cursor:pointer}.csc-history header button,.csc-history footer button{border:1px solid #8886;border-radius:6px;padding:3px 8px}
    .csc-history [role=status]{font-size:.82rem;color:var(--color-text-secondary,GrayText);margin:8px 0}
    .csc-history .history-path{overflow-wrap:anywhere;font-size:.88rem;margin:.3em 0}.csc-history :is(ul,ol){list-style:none;padding:0;margin:0;max-height:49vh;overflow:auto}.csc-history li button{display:block;text-align:start;width:100%;padding:8px;border-radius:6px;overflow-wrap:anywhere}
    .csc-history li button:hover,.csc-history li button:focus-visible{background:var(--color-background-secondary,ButtonFace)}
    .csc-history li small,.csc-history li span{display:block}.csc-history li small{color:var(--color-text-secondary,GrayText);margin:2px 0}
    .csc-history footer{margin-top:8px}.csc-history :focus-visible{outline:2px solid var(--color-text-accent,Highlight);outline-offset:1px}
  `;
  document.head.append(style);
  function el(tag,value){const node=document.createElement(tag);if(value!==undefined)node.textContent=value;return node;}
  let dialog,fileDialog,sequence=0,serial=Promise.resolve();
  function open(event) {
    fileDialog?.close();
    if(dialog?.open){dialog.querySelector('input').focus();return;}
    const previous=document.activeElement, box=el('dialog'), head=el('header'), title=el('h2','Search chat history');
    dialog=box;box.className='csc-history';title.id='csc-history-heading';box.setAttribute('aria-labelledby',title.id);
    const close=el('button','Close');close.type='button';close.onclick=()=>box.close();head.append(title,close);
    const field=el('input');field.type='search';field.maxLength=240;field.placeholder='Search for a phrase, filename or error';field.setAttribute('aria-label','Search local chat messages');field.autocomplete='off';
    const filters=el('div');filters.className='history-filters';
    const mode=el('select');mode.setAttribute('aria-label','Search mode');
    for(const [key,name] of [['text','Message text'],['mentioned','Files mentioned'],['edited','Files edited']]){
      const option=el('option',name);option.value=key;mode.append(option);
    }
    const scope=el('label'), projectOnly=el('input');projectOnly.type='checkbox';scope.append(projectOnly,'Current project only');
    const activePane=[...document.querySelectorAll('[data-csc-active-thread]')].find(p=>p.getClientRects().length);
    const activeRow=document.querySelector('[data-csc-chat-key][data-app-action-sidebar-thread-active="true"]');
    const thread=activePane?.dataset.cscActiveThread ?? activeRow?.dataset.cscChatKey?.match(/(?:^|:)local:([a-f0-9-]{36})$/i)?.[1] ?? null;
    const project=event?.detail?.project || activeRow?.closest('[data-app-action-sidebar-project-list-id]')?.dataset.appActionSidebarProjectListId ||
      activeRow?.dataset.cscOwner || null;
    projectOnly.disabled=!thread && !project;
    filters.append(mode,scope);
    const explain=()=>mode.value==='edited'?'Search successful file changes recorded by Codex. Shell commands can change files without recording their paths.':
      mode.value==='mentioned'?'Search filenames and paths in user and assistant messages.':'Search messages in current and archived chats on this desktop.';
    const status=el('p','Search messages in current and archived chats on this desktop.');status.setAttribute('role','status');
    const list=el('ul');list.setAttribute('aria-label','Matching messages');
    const foot=el('footer'), more=el('button','Show more');more.type='button';more.hidden=true;foot.append(more);
    box.append(head,field,filters,status,list,foot);
    let timer, cursor=null, count=0, navigating=false;
    function current(id){return box.open && sequence===id;}
    function result(row){
      const li=el('li'),button=el('button');button.type='button';
      const date=new Date(row.date),stamp=Number.isFinite(date.valueOf())?date.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'';
      const role=row.match==='edited'?'Recorded edit':row.role==='user'?'You':'Assistant';
      button.append(el('strong',row.title||'Untitled chat'),el('small',[row.project,stamp,role,row.archived?'Archived':''].filter(Boolean).join(' · ')),el('span',row.snippet));
      if(row.match==='edited' && row.worktree)button.append(el('small',row.worktree));
      button.onclick=()=>{navigating=true;box.close();
        if(row.turn) window.dispatchEvent(new CustomEvent('csc-resume',{detail:{
          thread:row.thread,turn:row.turn,item:row.item,role:row.role,source:'history-search',
          excerpt:row.match==='edited'?'':row.snippet.replace(/^…|…$/g,'')
        }}));
        else bridge.openChat(row.thread);
      };
      li.append(button);list.append(li);
    }
    function read(id,query){
      serial=serial.catch(()=>{}).then(async()=>{
        if(!current(id))return;
        try{
          const target=count+30;
          do {
            const page=await bridge.searchHistory(query,cursor,{mode:mode.value,projectOnly:projectOnly.checked,thread,project});
            if(!current(id))return;
            if(page.projectUnavailable){status.textContent='Open a chat in a local project to search that project.';more.hidden=true;return;}
            for(const hit of page.results) result(hit);
            count+=page.results.length;cursor=page.cursor;
            if(!cursor || count>=target || (!page.scanning && page.results.length)) {
              status.textContent=(count?count+' match'+(count===1?'':'es')+(cursor?' shown.':'.'):'No matches.')+
                (page.skipped?' Some histories could not be read.':'');
              more.hidden=!cursor;return;
            }
            status.textContent=count?'Searching older chats… '+count+' found.':'Searching older chats…';
          } while(current(id));
        } catch {if(current(id)){status.textContent='Search could not finish. Try again.';more.textContent='Try again';more.hidden=false;cursor=null;}}
      });
    }
    function start(){
      const id=++sequence;clearTimeout(timer);list.replaceChildren();more.hidden=true;more.textContent='Show more';cursor=null;count=0;
      const query=field.value.trim();
      if(!query){status.textContent=explain();return;}
      status.textContent='Searching local chats…';
      timer=setTimeout(()=>read(id,query),200);
    }
    more.onclick=()=>{more.hidden=true;if(!cursor){start();return;}status.textContent='Searching older chats…';read(sequence,field.value.trim());};
    field.oninput=start;mode.onchange=()=>{field.placeholder=mode.value==='text'?'Search for a phrase, filename or error':'Search for a filename or path';start();};projectOnly.onchange=start;
    box.addEventListener('keydown',e=>{
      if(e.isComposing)return;
      const buttons=[...list.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);
      if(e.target===field && e.key==='Enter' && buttons.length){e.preventDefault();buttons[0].click();return;}
      if(!buttons.length || (e.target!==field && index<0))return;
      if(e.key==='ArrowDown'){e.preventDefault();buttons[Math.min(index+1,buttons.length-1)].focus();}
      if(e.key==='ArrowUp' && index>=0){e.preventDefault();(buttons[index-1] || field).focus();}
    });
    box.addEventListener('close',()=>{clearTimeout(timer);if(dialog===box){++sequence;dialog=null;}box.remove();if(!navigating && !dialog?.open && !fileDialog?.open && previous?.isConnected)previous.focus();},{once:true});
    document.body.append(box);box.showModal();field.focus();
  }
  function openFile(event) {
    const {thread,turn,path}=event.detail || {};
    if(!thread || typeof path!=='string' || !path.trim() || typeof bridge.fileHistory!=='function')return;
    const previous=document.activeElement;
    dialog?.close();fileDialog?.close();
    const box=el('dialog'), head=el('header'), title=el('h2','File history across chats'), close=el('button','Close');
    fileDialog=box;box.className='csc-history';title.id='csc-file-history-heading';box.setAttribute('aria-labelledby',title.id);
    close.type='button';close.onclick=()=>box.close();head.append(title,close);
    const file=el('p',path), root=el('p');file.className=root.className='history-path';
    const status=el('p','Finding recorded edits…');status.setAttribute('role','status');
    const list=el('ol');list.setAttribute('aria-label','Recorded edits, newest first');
    const foot=el('footer'), more=el('button','Show more');more.type='button';more.hidden=true;foot.append(more);
    box.append(head,file,root,status,list,foot);
    let cursor=null,navigating=false,busy=false;
    const current=()=>box.open && box===fileDialog;
    function addEdit(row) {
      const li=el('li'),button=el('button'),date=new Date(row.date);button.type='button';
      const stamp=row.date && Number.isFinite(date.valueOf())?date.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Time unavailable';
      button.append(el('strong',row.title||'Untitled chat'),el('small',[stamp,row.project,row.archived?'Archived':'',row.thread.slice(0,8)].filter(Boolean).join(' · ')),el('span',row.label));
      button.onclick=()=>{navigating=true;box.close();window.dispatchEvent(new CustomEvent('csc-resume',{
        detail:{thread:row.thread,turn:row.turn,role:'turn',source:'file-history'}
      }));};
      li.append(button);list.append(li);
    }
    async function readEdits() {
      if(busy)return;
      busy=true;more.hidden=true;
      try {
        do {
          const page=await bridge.fileHistory({thread,turn,path,cursor});
          if(!current())return;
          file.textContent=page.file || path;
          root.textContent=page.worktree?'Worktree · '+page.worktree:'';
          if(!page.worktree){status.textContent='The Git worktree for this path could not be identified.';return;}
          for(const row of page.rows)addEdit(row);
          cursor=page.cursor;
          if(!page.scanning){
            const count=list.children.length;
            status.textContent=(count?count+' recorded edit'+(count===1?'':'s')+(cursor?' shown, newest first.':', newest first.'):'No recorded edits for this path.')+
              (page.skipped?' Some local histories could not be read.':'');
            more.textContent='Show more';more.hidden=!cursor;return;
          }
          status.textContent='Checking current and archived chats for recorded edits…';
        } while(cursor && current());
      } catch {
        if(current()){cursor=null;status.textContent='File history could not finish. Try again.';more.textContent='Try again';more.hidden=false;}
      } finally {busy=false;}
    }
    more.onclick=()=>{if(!cursor)list.replaceChildren();readEdits();};
    box.addEventListener('close',()=>{if(fileDialog===box)fileDialog=null;box.remove();
      if(!navigating && !dialog?.open && !fileDialog?.open && previous?.isConnected)previous.focus();
    },{once:true});
    document.body.append(box);box.showModal();close.focus();readEdits();
  }
  window.addEventListener('csc-file-history',openFile);
  window.addEventListener('csc-open-history-search',open);
  window.addEventListener('keydown',e=>{
    if(e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase()!=='k')return;
    e.preventDefault();e.stopImmediatePropagation();open();
  },true);
}
