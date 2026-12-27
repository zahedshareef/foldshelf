// Test the actual main-process handlers with a fake Electron window/OS.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module'),{EventEmitter}=require('node:events');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('native IPC handles shortcut conflicts, drag, auto-fold, read-only profiles and interrupted shelf removal',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fold-native-')); const file=path.join(dir,'sample.txt');fs.writeFileSync(file,'original');
 const updates=[];
 let win,focused=true,drags=[],notices=[],resolveDialog,dialogStarted=false,shortcut=null,clipReads=0,copied='alpha\nbeta';const key=require('node:crypto').randomBytes(32);const crypto=require('node:crypto');const safeStorage={isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=> 'keyring',encryptString:s=>{const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,cipher.update(s,'utf8'),cipher.final(),cipher.getAuthTag()])},decryptString:b=>{const d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString('utf8')}};
 const handlers=new Map(),ipc=new EventEmitter();ipc.handle=(n,fn)=>handlers.set(n,fn);
 const app=new EventEmitter();Object.assign(app,{setName(){},getPath:()=>dir,requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve(),quit(){}});
 const wc=new EventEmitter();Object.assign(wc,{mainFrame:{},send:(name,value)=>{if(name==='shelf:state')updates.push(value);if(name==='shelf:notice')notices.push(value)},startDrag:item=>drags.push(item),setWindowOpenHandler(){},session:{setPermissionRequestHandler(){}}});
 class Window extends EventEmitter{constructor(){super();win=this;this.webContents=wc}isDestroyed(){return false}setBounds(b){this.bounds=b}show(){}showInactive(){}focus(){focused=true;this.emit('focus')}isFocused(){return focused}setAlwaysOnTop(){}setVisibleOnAllWorkspaces(){}loadFile(){}}
 let tray;
 const warnings=[];
 class Tray extends EventEmitter{
  constructor(){super();tray=this}
  setToolTip(){}
  setContextMenu(menu){this.menu=menu}
 }
 const display={id:1,workArea:{x:0,y:0,width:1000,height:800}},screen=new EventEmitter();Object.assign(screen,{getAllDisplays:()=>[display],getPrimaryDisplay:()=>display,getCursorScreenPoint:()=>({x:995,y:795}),getDisplayNearestPoint:()=>display});
 const icon={resize:()=>icon,setTemplateImage(){}};
 const fake={app,clipboard:{readText:()=>{clipReads++;return copied},writeText:t=>{copied=t}},safeStorage,BrowserWindow:Window,screen,ipcMain:ipc,dialog:{showMessageBox:async options=>warnings.push(options),showOpenDialog:()=>{dialogStarted=true;return new Promise(r=>resolveDialog=r)}},shell:{},Tray,Menu:{buildFromTemplate:items=>items},nativeImage:{createFromPath:()=>icon},globalShortcut:{register(_key,fn){shortcut=fn;return true},unregisterAll(){}}};
 const real=Module._load;Module._load=function(request,...args){return request==='electron'?fake:real.call(this,request,...args)};
 try{require('../src/main.cjs');await wait(0);const evt={sender:wc,senderFrame:wc.mainFrame};
 const invoke=async(name,...args)=>{const r=await handlers.get('shelf:'+name)(evt,...args);assert.equal(r.ok,true,r.error);return r.value};
 const clipPath=path.join(dir,'clips.encrypted.json');assert.equal(clipReads,0);assert.equal(fs.existsSync(clipPath),false);await invoke('appearance',{theme:'night',backdrop:'dusk',nearCursor:true});shortcut();assert.deepEqual(win.bounds,{x:490,y:150,width:510,height:650});shortcut();await wait(250);assert.equal(win.bounds.width,76);await invoke('toggle',true);await invoke('toggle',false);assert.equal(clipReads,0);assert.equal((await invoke('get')).clips.length,0);assert.equal(await invoke('readClipboard'),'alpha\nbeta');assert.equal(clipReads,1);assert.equal(fs.existsSync(clipPath),false);assert.deepEqual(require('../src/clips.cjs').load(clipPath,safeStorage),[]);const saved=await invoke('saveClip',{text:'alpha\nbeta',title:'Demo',tags:['test'],shelfId:'personal'});const clipId=saved.clips[0].id;assert.ok(!fs.readFileSync(clipPath,'utf8').includes('alpha'));assert.equal(require('../src/clips.cjs').load(clipPath,safeStorage)[0].text,'alpha\nbeta');await invoke('copyClip',clipId,1);assert.equal(copied,'beta');await invoke('deleteClip',clipId);assert.deepEqual(require('../src/clips.cjs').load(clipPath,safeStorage),[]);assert.equal(clipReads,1);const r=await invoke('pin',[file],'work');const id=r.state.items[0].id;assert.equal(r.state.items[0].shelfId,'work');await invoke('moveTo',id,'personal',null);await invoke('createShelf',{name:'Lab',icon:'code',color:'violet'});const shelfId=(await invoke('get')).activeShelf;await invoke('moveTo',id,shelfId,null);await invoke('removeShelf',shelfId);assert.equal((await invoke('get')).items[0].shelfId,'personal');assert.equal(require('../src/store.cjs').load(path.join(dir,'shelf.json')).items[0].id,id);
 ipc.emit('shelf:dragOut',evt,id);assert.equal(drags[0].file,file);
 ipc.emit('shelf:dragOut',evt,file);assert.equal(drags.length,1);assert.match(notices.at(-1),/not found/i);
 ipc.emit('shelf:dragOut',{sender:{},senderFrame:{}},id);assert.equal(drags.length,1);
 assert.equal(fs.readFileSync(file,'utf8'),'original');
 await invoke('toggle',true);const picking=invoke('choose','file');assert.equal(dialogStarted,true);focused=false;win.emit('blur');await wait(500);assert.equal((await invoke('get')).expanded,true);
 focused=true;resolveDialog({canceled:true});await picking;await invoke('autoFold',false);focused=false;win.emit('blur');await wait(500);assert.equal((await invoke('get')).expanded,true);
 await invoke('autoFold',true);win.emit('blur');await wait(700);assert.equal((await invoke('get')).expanded,false);assert.equal(win.bounds.width,76);
 fs.unlinkSync(file);ipc.emit('shelf:dragOut',evt,id);assert.equal(drags.length,1);assert.match(notices.at(-1),/no longer available/);
 // Restart with an unreadable profile and exercise real IPC write paths.
 const shelfPath=path.join(dir,'shelf.json');
 const restart=async()=>{
  for(const emitter of [app,ipc,wc,screen])emitter.removeAllListeners();
  handlers.clear();
  delete require.cache[require.resolve('../src/main.cjs')];
  require('../src/main.cjs');
  await wait(0);
  return invoke('get');
 };
 await invoke('moveTo',id,'work',null);
 await invoke('saveClip',{text:'private test snippet',shelfId:'work'});
 const checkLocation=(snapshot,location)=>{
  assert.equal(snapshot.shelves.some(s=>s.id==='work'),location==='work');
  assert.equal(snapshot.items[0].shelfId,location);
  assert.equal(snapshot.clips[0].shelfId,location);
  assert.equal(snapshot.clips[0].text,'private test snippet');
 };
 const rename=fs.renameSync;
 const journal=clipPath+'.removal';
 for(const target of [shelfPath,clipPath,journal]){
  updates.length=0;
  fs.renameSync=(from,to)=>{
   if(to===target){fs.renameSync=rename;throw Error('Injected write failure')}
   return rename(from,to);
  };
  let result;
  try{result=await handlers.get('shelf:removeShelf')(evt,'work')}
  finally{fs.renameSync=rename}
  assert.equal(result.ok,false);
  assert.equal(updates.length,0);
  checkLocation(await invoke('get'),'work');
  checkLocation(await restart(),'work');
 }
 // Simulate an interruption after the snippet move by blocking rollback too.
 let moved=false;
 fs.renameSync=(from,to)=>{
  if(to===shelfPath || (to===clipPath && moved))throw Error('Disk unavailable');
  if(to===clipPath)moved=true;
  return rename(from,to);
 };
 try {
  assert.equal((await handlers.get('shelf:removeShelf')(evt,'work')).ok,false);
 } finally {fs.renameSync=rename}
 assert.match((await invoke('get')).loadError,/pending/);
 assert.equal((await handlers.get('shelf:autoFold')(evt,false)).ok,false);
 assert.equal((await handlers.get('shelf:deleteClip')(evt,'anything')).ok,false);
 assert.equal(fs.readFileSync(journal,'utf8').includes('private test snippet'),false);
 assert.equal(require('../src/clips.cjs').load(clipPath,safeStorage)[0].shelfId,'personal');
 const available=safeStorage.isEncryptionAvailable;
 safeStorage.isEncryptionAvailable=()=>false;
 try {
  assert.match((await restart()).loadError,/pending/);
  assert.equal(fs.existsSync(journal),true);
 } finally {safeStorage.isEncryptionAvailable=available}
 checkLocation(await restart(),'work');
 assert.equal(fs.existsSync(journal),false);
 const base=require('../src/store.cjs').load(shelfPath);
 const encrypted=fs.readFileSync(clipPath);
 for(const profile of [{...base,items:[...base.items,null]}, {...base,version:99}]){
  const original=Buffer.from(JSON.stringify(profile,null,2));
  fs.writeFileSync(shelfPath,original);
  const current=await restart();
  assert.match(current.loadError,/read-only/);
  assert.equal(current.items.length,profile.version===99?0:1);
  assert.equal((await invoke('selectShelf','work')).activeShelf,'work');
  for(const [name,arg] of [['autoFold',false],['removeShelf','work']]){
   const result=await handlers.get('shelf:'+name)(evt,arg);
   assert.equal(result.ok,false);
   assert.match(result.error,/read-only/);
  }
  assert.deepEqual(fs.readFileSync(shelfPath),original);
  assert.deepEqual(fs.readFileSync(clipPath),encrypted);
 }
 fs.writeFileSync(shelfPath,JSON.stringify(base));
 checkLocation(await restart(),'work');
 // Simulate shutdown after both renames, before journal cleanup.
 const unlink=fs.unlinkSync;
 fs.unlinkSync=target=>{
  if(target===journal)throw Error('Cleanup blocked');
  return unlink(target);
 };
 updates.length=0;
 try {
  const result=await invoke('removeShelf','work');
  checkLocation(result,'personal');
  assert.match(result.loadError,/Cleanup is pending/);
 }
 finally {fs.unlinkSync=unlink}
 assert.equal(updates.length,1);
 checkLocation(updates[0],'personal');
 assert.equal(fs.existsSync(journal),true);
 for(const target of [clipPath,shelfPath]){
  const savedBytes=fs.readFileSync(target);
  fs.unlinkSync(target);
  assert.match((await restart()).loadError,/pending/);
  assert.equal(fs.existsSync(journal),true);
  fs.writeFileSync(target,'broken');
  assert.match((await restart()).loadError,/pending/);
  assert.equal(fs.existsSync(journal),true);
  fs.writeFileSync(target,savedBytes);
 }
 checkLocation(await restart(),'personal');
 assert.equal(fs.existsSync(journal),false);
 await invoke('moveTo',id,'projects',null);
 await invoke('saveClip',{text:'normal',shelfId:'projects'});
 updates.length=0;
 const removed=await invoke('removeShelf','projects');
 assert.equal(removed.loadError,'');
 assert.equal(updates.length,1);
 assert.equal(fs.existsSync(journal),false);
 const reopened=await restart();
 assert.equal(reopened.items[0].shelfId,'personal');
 assert.deepEqual(reopened.clips.map(c=>c.shelfId),['personal','personal']);
 assert.equal(warnings.length,0);
 for(const register of [()=>false,()=>{throw Error('Registration unavailable')}]){
  fake.globalShortcut.register=register;
  await restart();
  win.emit('ready-to-show');
  assert.equal(warnings.length,1);
  const warning=warnings.pop();
  assert.match(warning.message,/Shift\+Space/);
  assert.match(warning.detail,process.platform==='darwin'?/menu bar/:/system tray/);
  assert.match(warning.detail,/Open \/ close shelf/);
  const toggle=tray.menu.find(item=>item.label==='Open / close shelf');
  toggle.click();
  assert.equal((await invoke('get')).expanded,true);
  tray.emit('click');
  assert.equal((await invoke('get')).expanded,false);
 }
 }finally{Module._load=real;fs.rmSync(dir,{recursive:true,force:true})}
});
