// Shared by the sidebar catalogue and the history reader, including their workers.
;globalThis[Symbol.for('codex.mods.projectFolders')]=function makeProjectFolders(
  path=require('node:path'),realpath=require('node:fs/promises').realpath
){
  const roots=new Map(),windows=path.sep==='\\';
  function normal(folder){
    const absolute=path.resolve(folder);
    return windows?path.toNamespacedPath(absolute).toLowerCase():absolute;
  }
  function record(folder,id){
    const root=normal(folder);
    roots.set(root,roots.has(root) && roots.get(root)!==id?null:id);
  }
  async function add(folder,id){
    if(typeof folder!=='string' || !path.isAbsolute(folder))return;
    record(folder,id);
    // Windows can save a project under an 8.3 alias but record the chat under
    // the expanded name. Resolve only configured local roots with short names.
    // Never access a filesystem path supplied by a chat during lookup.
    if(windows && /^(?:\\\\\?\\)?[a-z]:[\\/]/i.test(folder) && /~\d+(?:[.\\/]|$)/.test(folder)){
      try{record(await realpath(folder),id);}catch{/* Offline or missing root. */}
    }
  }
  function owner(cwd){
    if(!roots.size || typeof cwd!=='string' || !path.isAbsolute(cwd))return null;
    let dir=normal(cwd);
    for(;;){
      if(roots.has(dir))return roots.get(dir);
      const parent=path.dirname(dir);
      if(parent===dir)return null;
      dir=parent;
    }
  }
  return {add,owner};
};
