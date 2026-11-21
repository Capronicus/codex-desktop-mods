// Renderer controls for the desktop's local conversation review.
function installChatReviewTools() {
  const api = window.localChatDetails;
  if (!api?.reviewChat || window.cscChatReviewInstalled) return;
  window.cscChatReviewInstalled = true;
  const names = {compare:'Branches', notes:'Next steps', usage:'Token usage'};
  const feature = {compare:'branch_comparison', notes:'next_step_notes', usage:'token_usage_view'};
  const available = key => Object.hasOwn(names, key) && api.featureStates?.[feature[key]] !== 'unsupported';
  const tabs = Object.keys(names).filter(available);
  if (!tabs.length) return;
  const number = new Intl.NumberFormat();
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('csc-next-step-updates') : null;
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function button(text, click) {
    const el = node('button',text);
    el.type = 'button'; el.addEventListener('click',click); return el;
  }
  function label(name, input) { const el = node('label', name); el.append(input); return el; }
  let activeDialog, render = 0;
  const style = node('style');
  style.textContent = `
    .csc-review{width:min(760px,92vw);max-height:83vh;box-sizing:border-box;padding:18px;border-radius:12px;background:Canvas;color:CanvasText;border:1px solid color-mix(in srgb,currentColor 32%,transparent);font:14px/1.45 system-ui}
    .csc-review::backdrop{background:#0006}
    .csc-review h2,.csc-review h3,.csc-review p{margin:0}
    .csc-review header,.csc-review nav,.csc-review .review-actions,.csc-note-strip{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .csc-review header{justify-content:space-between;margin-bottom:12px}.csc-review h2{font-size:1.18rem}.csc-review h3{font-size:1rem}
    .csc-review nav{border-bottom:1px solid GrayText;margin-bottom:12px;padding-bottom:8px}
    .csc-review button,.csc-review select,.csc-review textarea{font:inherit;color:inherit;background:Canvas;border:1px solid color-mix(in srgb,currentColor 34%,transparent);padding:4px 8px;border-radius:6px}
    .csc-review button{cursor:pointer}.csc-review button[aria-pressed=true]{font-weight:650;border-color:currentColor}
    .csc-review section,.csc-review article,.csc-review form,.csc-review label{display:grid;gap:6px}
    .csc-review article{padding:9px 0;border-bottom:1px solid color-mix(in srgb,currentColor 20%,transparent)}
    .csc-review .review-body{display:grid;align-content:start;gap:12px;overflow-wrap:anywhere}
    .csc-review select,.csc-review textarea{width:100%;max-width:100%;box-sizing:border-box}
    .csc-review .review-columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
    .csc-review .review-passage{white-space:pre-wrap}.csc-review small{color:var(--color-text-secondary,GrayText)}
    .csc-review [role=alert]:empty,.csc-note-strip[hidden]{display:none}.csc-note-strip{flex-basis:100%;min-width:0}
    [data-csc-chat-tools]:has(.csc-note-strip){flex-wrap:wrap}.csc-note-strip span{max-width: min(64ch,68%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    @media(max-width:580px){.csc-review .review-columns{grid-template-columns:1fr}}
  `;
  document.head.append(style);
  const barStates = new WeakMap();
  function jump(thread, turn, role='user') {
    activeDialog?.close();
    if (!turn) return api.openChat(thread);
    window.dispatchEvent(new CustomEvent('csc-resume',{detail:{thread,turn,role,source:'chat-review'}}));
  }
  function changed(thread) {
    refreshBars(thread);
    channel?.postMessage({thread});
  }
  function request(op, thread, details = {}) { return api.reviewChat({op,thread,...details}); }
  function errorText(e) { return String(e?.message || e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''); }
  function open(detail) {
    const {thread} = detail || {};
    if (typeof thread !== 'string' || !uuid.test(thread)) return;
    activeDialog?.close();
    const dialog = node('dialog', null, 'csc-review');
    dialog.setAttribute('aria-label','Chat review');
    const header = node('header'), nav = node('nav'), body = node('div',null,'review-body'), errors = node('p');
    nav.setAttribute('aria-label','Chat review views'); errors.setAttribute('role','alert');
    header.append(node('h2','Chat review'), button('Close',()=>dialog.close()));
    dialog.append(header, nav, errors, body); document.body.append(dialog); activeDialog=dialog;
    dialog.addEventListener('close',()=>{dialog.remove(); if (activeDialog===dialog) activeDialog=null;});
    let view = available(detail.view) ? detail.view : (available('notes')?'notes':tabs[0]);
    const tabButtons = new Map(tabs.map(key => [key,button(names[key],()=>show(key))]));
    nav.append(...tabButtons.values()); dialog.showModal(); show(view);
    function show(key) {
      view=key;
      const version=++render, current=()=>activeDialog===dialog && dialog.open && version===render;
      const fail=e=>{if(current()) errors.textContent=errorText(e);};
      for(const [tab, el] of tabButtons) el.setAttribute('aria-pressed',String(tab===view));
      body.replaceChildren(node('p','Loading…')); errors.textContent='';
      const draw = key==='compare' ? branches : key==='usage' ? usage : notes;
      draw(current, fail).catch(fail);
    }
    async function branches(current, fail) {
      const options=node('select'), controls=node('div',null,'review-actions'), result=node('section'), status=node('small');
      options.setAttribute('aria-label','Related chat');
      const seen=new Set();
      let selectionVersion=0;
      async function comparison(offset=0) {
        const selection=++selectionVersion, other=options.value;
        result.replaceChildren(node('p','Comparing local histories…'));
        const data=await request('compare',thread,{other,offset});
        if(!current() || selection!==selectionVersion) return;
        result.replaceChildren();
        const shared=data.left.shared;
        const sharedSection=node('section');
        sharedSection.append(node('h3','Last shared turn'));
        if (shared) {
          sharedSection.append(node('p',shared.prompt || shared.reply || shared.turn,'review-passage'),
            button(shared.turn?'Jump to shared turn':'Open chat',()=>jump(thread,shared.turn,shared.prompt?'user':'assistant')));
        } else sharedSection.append(node('p','No shared turn was found in these local histories.'));
        result.append(sharedSection);
        const columns=node('div',null,'review-columns'); result.append(columns);
        for (const [i,side] of [data.left,data.right].entries()) {
          const col=node('section'); columns.append(col);
          const name = i ? options.selectedOptions[0]?.textContent : 'This chat';
          col.append(node('h3',name),node('small',number.format(side.count)+' divergent '+(side.count===1?'turn':'turns')));
          for(const record of side.turns){
            const row=node('article');
            for (const [name,text] of [['Prompt',record.prompt],['Reply',record.reply]]) if(text) {
              row.append(node('strong',name),node('p',text,'review-passage'));
            }
            if(record.files.length) row.append(node('small','Files mentioned · '+record.files.join(', ')+(record.fileCount>record.files.length?' …':'')));
            row.append(button(record.turn?'Jump to turn':'Open chat',()=>jump(side.thread,record.turn,record.prompt?'user':'assistant')));col.append(row);
          }
        }
        const actions=node('div',null,'review-actions');
        if (offset) actions.append(button('Previous turns',()=>comparison(Math.max(0,offset-24)).catch(fail)));
        if (data.next < Math.max(data.left.count,data.right.count)) actions.append(button('More turns',()=>comparison(data.next).catch(fail)));
        result.append(actions);
      }
      options.onchange=()=>comparison().catch(fail);
      body.replaceChildren(controls,status,result);
      let offset=0, selected=false;
      do {
        status.textContent='Looking for related local chats…';
        const data=await request('family',thread,{offset});
        if(!current()) return;
        for(const row of data.matches) if(!seen.has(row.thread)) {
          seen.add(row.thread);
          const opt=node('option',row.relation+' · '+row.title); opt.value=row.thread; options.append(opt);
        }
        if(!selected && options.length) {
          controls.append(label('Compare with',options));selected=true;comparison().catch(fail);
        }
        offset=data.next;
      } while(offset!==null && current());
      status.textContent=options.length?'':'No parent, child or sibling with a recorded fork relationship was found on this desktop.';
    }
    async function usage(current, fail) {
      const list=node('section'), actions=node('div',null,'review-actions');
      async function load(offset) {
        const data=await request('usage',thread,{offset});
        if(!current()) return;
        if(!offset) {
          body.replaceChildren(node('h3','Largest turns first'));
          if (!data.count) { body.append(node('p','No per-turn token usage was recorded for this chat.'));return; }
          body.append(node('p',number.format(data.total)+' tokens across '+number.format(data.count)+' measured '+(data.count===1?'turn':'turns')+'.'),list,actions);
          if(data.unmeasured>0) body.insertBefore(node('small',number.format(data.unmeasured)+' additional '+(data.unmeasured===1?'turn has':'turns have')+' no recorded total.'),list);
        }
        for(const record of data.rows){
          const row=node('article');
          row.append(node('strong',number.format(record.tokens)+' tokens'),node('p',record.prompt || record.turn));
          const p=record.parts;
          if (p) {
            const counts=[['input','input'],['cached','cached input'],['output','output'],['reasoning','reasoning output']];
            row.append(node('small',counts.filter(([k])=>Number.isSafeInteger(p[k])).map(([k,title])=>number.format(p[k])+' '+title).join(' · ')));
          } else row.append(node('small','Input and output breakdown unavailable.'));
          row.append(button('Jump to turn',()=>jump(thread,record.turn,record.prompt?'user':'assistant'))); list.append(row);
        }
        actions.replaceChildren();
        if(data.next!==null) actions.append(button('Show more turns',e=>{const target=e.currentTarget;target.disabled=true;load(data.next).catch(err=>{target.disabled=false;fail(err);});}));
      }
      await load(0);
    }
    async function notes(current, fail) {
      const summary = await request('notes',thread);
      if(!current()) return;
      const list=node('section'), form=node('form'), input=node('textarea'), turns=node('select'), add=node('button','Save next step');
      const moreTurns=button('Earlier turns',()=>loadTurns().catch(fail)), newNote=node('section');
      const roles=new Map();
      let turnOffset=0, id=crypto.randomUUID();
      newNote.append(node('h3','Add a next step'));input.maxLength=2000;input.rows=2; input.required=true;
      turns.required=true;add.type='submit';
      if(uuid.test(detail.turn || '')) {
        const anchored=node('option','Selected turn · '+detail.turn);anchored.value=detail.turn;turns.append(anchored);
        roles.set(detail.turn,detail.role==='assistant'?'assistant':'user');
      }
      async function loadTurns() {
        moreTurns.disabled=true;
        const next=await request('turns',thread,{offset:turnOffset});
        if(!current()) return;
        for (const row of next.rows) {
          const existing=[...turns.options].find(o=>o.value===row.turn);
          if (existing) existing.textContent=row.prompt;
          else { const o=node('option',row.prompt);o.value=row.turn;turns.append(o); }
        }
        turnOffset=next.next;moreTurns.hidden=turnOffset===null;moreTurns.disabled=false;
        if(!turns.length){const el=node('option','No recorded turns');el.value='';turns.append(el);add.disabled=true;}
      }
      form.append(label('Turn',turns),moreTurns,label('Note',input),add);newNote.append(form);
      form.onsubmit=async event=>{
        event.preventDefault();
        if(!input.value.trim() || !turns.value)return;
        add.disabled=true;
        try {
          await request('add',thread,{id,body:input.value,turn:turns.value,role:roles.get(turns.value)||'user',scope:summary.scope});
          changed(thread);if(current()){id=crypto.randomUUID();show('notes');}
        } catch(e){if(current())add.disabled=false;fail(e);}
      };
      const more=node('div',null,'review-actions');
      function showRows(data) {
        for(const record of data.rows){
          const row=node('article');row.append(node('p',record.body,'review-passage'));
          const actions=node('div',null,'review-actions');
          actions.append(button('Jump to turn',()=>jump(thread,record.turn,record.role)),button(record.done?'Reopen':'Mark done',async event=>{
            const target=event.currentTarget;target.disabled=true;
            try{await request('done',thread,{scope:data.scope,id:record.id,done:!record.done});changed(thread);if(current()) show('notes');}
            catch(e){target.disabled=false;fail(e);}
          }));
          if(record.done) row.append(node('small','Completed'));
          row.append(actions);list.append(row);
        }
        more.replaceChildren();
        if(data.next!==null) more.append(button('Show more notes', async event=>{
          const target=event.currentTarget;target.disabled=true;
          try{const page=await request('notes',thread,{offset:data.next});if(current()) showRows(page);}
          catch(e){target.disabled=false;fail(e);}
        }));
      }
      body.replaceChildren(newNote, list, more);showRows(summary);
      await loadTurns();
      if(current() && detail.turn) input.focus();
    }
  }

  async function refreshOne(bar) {
    const thread=bar.dataset.cscChatTools, state=barStates.get(bar);
    if (!state || !available('notes')) return;
    const version=++state.version;
    try {
      const data=await request('notes',thread);
      if(!bar.isConnected || state.version!==version || bar.dataset.cscChatTools!==thread) return;
      const latest=data.rows.find(n=>!n.done);
      const strip=state.strip;strip.replaceChildren();strip.hidden=!latest;
      if(!latest)return;
      const body=node('span','Next step · '+latest.body);body.title=latest.body;
      strip.append(body,button('Jump',()=>jump(thread,latest.turn,latest.role)),
        button('Mark done',async e=>{
          const btn=e.currentTarget;btn.disabled=true;
          try{await request('done',thread,{id:latest.id,scope:data.scope,done:true});changed(thread);}
          catch(err){btn.disabled=false;body.textContent=errorText(err);}
        }));
      if(data.active>1) strip.append(button('+'+number.format(data.active-1)+' more',()=>open({thread,view:'notes'})));
    } catch { /* Review remains accessible if note storage is briefly unavailable. */ }
  }
  function refreshBars(thread) {
    for(const bar of document.querySelectorAll('[data-csc-chat-tools]')) if(!thread || thread===bar.dataset.cscChatTools) refreshOne(bar);
  }
  function mount() {
    for(const bar of document.querySelectorAll('[data-csc-chat-tools]')){
      const thread=bar.dataset.cscChatTools;
      if(!uuid.test(thread) || barStates.get(bar)?.thread===thread) continue;
      for(const el of bar.querySelectorAll(':scope > [data-csc-review-bar]')) el.remove();
      const opener=button('Chat review',()=>open({thread}));opener.dataset.cscReviewBar='';
      const strip=node('div',null,'csc-note-strip');strip.dataset.cscReviewBar='';strip.hidden=true;
      bar.append(opener,strip);barStates.set(bar,{thread,strip,version:0});refreshOne(bar);
    }
  }
  new MutationObserver(records=>{
    if(records.some(r=>r.type==='attributes' || [...r.addedNodes].some(n=>n.nodeType===1 &&
      (n.hasAttribute('data-csc-chat-tools') || n.querySelector('[data-csc-chat-tools]'))))) mount();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-csc-chat-tools']});
  window.addEventListener('csc-review',e=>open(e.detail));
  window.addEventListener('focus',()=>refreshBars());
  if(channel) channel.onmessage=e=>{if(uuid.test(e.data?.thread || '')) refreshBars(e.data.thread);};
  mount();
}
