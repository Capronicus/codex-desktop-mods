;(() => {
  if (!process.isMainFrame || location.protocol !== 'app:' || location.hostname !== '-') return;
  const {contextBridge, ipcRenderer} = require('electron');
  const groups = ipcRenderer.sendSync('local-sidebar:groups');
  const compatibility = ipcRenderer.sendSync('local-mods:compatibility');
  const featureStates = Object.fromEntries((compatibility?.features ?? []).map(f => [f.id, f.state]));
  // Older builds handle links through IPC. Newer builds supply the desktop
  // window service from the renderer. Keep link construction in this bridge.
  let openLink = url => ipcRenderer.invoke('codex_desktop:message-from-view', {type:'open-in-browser',url});
  contextBridge.exposeInMainWorld('localChatDetails', {
    compatibility,
    featureStates,
    searchHistory: (query, cursor, options) => ipcRenderer.invoke('local-history:search', query, cursor, options),
    fileHistory: request => ipcRenderer.invoke('local-history:file',request),
    workSessions: request => ipcRenderer.invoke('local-work:sessions',request),
    projectInsights: request => ipcRenderer.invoke('local-project:insights', request),
    reviewChat: request => ipcRenderer.invoke('local-chat-review:request', request),
    visuals: ipcRenderer.sendSync('local-mod-controls:visuals'),
    subsectionParents: groups.parents,
    sidebarProjectKeys: groups.projectKeys,
    effectsAccount: groups.effectsAccount,
    onOpenLink: handler => { openLink = handler; },
    openMaintenance: () => openLink('codex://mcp-app/codex-desktop-mods@capronicus-desktop-mods/open_mod_maintenance'),
    openModControls: async context => {
      if (context) await ipcRenderer.invoke('local-chat-actions:context', context);
      return openLink('codex://mcp-app/chat-sync@capronicus-desktop-mods/open_mod_controls');
    },
    openChat: id => /^[a-f0-9-]{36}$/.test(id) && openLink('codex://threads/'+id),
    listenActions: listener => {
      ipcRenderer.on('local-chat-actions:command', (_, command) => listener(command));
      const attach = () => ipcRenderer.send('local-chat-actions:listen');
      window.addEventListener('load', attach, {once:true});
      window.addEventListener('focus', attach);
      attach();
    },
    saveReading: cursor => ipcRenderer.invoke('local-chat-actions:reading',cursor),
    savePerformance: report => ipcRenderer.invoke('local-chat-actions:performance', report),
    savedViewData: options => ipcRenderer.invoke('local-sidebar:saved-view-data',options),
    marks: payload => ipcRenderer.invoke('local-marks:exchange', payload),
    delivery: ids => ipcRenderer.invoke('local-chat-sync:delivery', ids),
    colourMembers: (kind,id) => ipcRenderer.invoke('local-sidebar-colours:members',kind,id),
    colours: (mode, entries, previous) => ipcRenderer.invoke('local-sidebar-colours:preferences', mode, entries, previous),
    forkParents: ids => ipcRenderer.invoke('local-chat-details:fork-parents', ids),
    readTurns: (threadId, turnIds) => ipcRenderer.invoke('local-chat-details:read-turns', threadId, turnIds),
  });
})();
