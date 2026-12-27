const {app,BrowserWindow,screen,ipcMain,dialog,shell,Tray,Menu,nativeImage,globalShortcut,clipboard,safeStorage}=require('electron');
const path=require('node:path'); const fs=require('node:fs'); const S=require('./store.cjs');const C=require('./clips.cjs');
let win,tray,state,file,expanded=false,loadError='',displayId=null,quitting=false,collapseTimer,blurTimer,modalDepth=0,nativeDragging=false,clips=[],clipFile,clipError='',clipUnlocked=false,cursorMode=false;
const removal=require('./removal.cjs');
function resolveRemoval(){
 try {
  removal.recover(file,clipFile,loadError?null:state,clipUnlocked?safeStorage:null);
 } catch {
  clipUnlocked=false;
  clipError=loadError='Shelf removal recovery is pending. Check secure storage and disk access, then restart FoldShelf. Editing is disabled.';
  throw Error(loadError);
 }
}
app.setName('FoldShelf');
const lock=app.requestSingleInstanceLock();if(!lock)app.quit();else{app.on('second-instance',()=>setExpanded(true));app.whenReady().then(start);}
function getDisplay(){return screen.getAllDisplays().find(d=>d.id===displayId)||screen.getPrimaryDisplay();}
function setExpanded(value,near=false){if(!win||win.isDestroyed())return;clearTimeout(collapseTimer);clearTimeout(blurTimer);expanded=!!value;
if(expanded){cursorMode=near;if(near){const pt=screen.getCursorScreenPoint(),work=screen.getDisplayNearestPoint(pt).workArea;const b=S.bounds(work,state.corner,true);b.x=Math.max(work.x,Math.min(pt.x-30,work.x+work.width-b.width));b.y=Math.max(work.y,Math.min(pt.y-30,work.y+work.height-b.height));win.setBounds(b);}else win.setBounds(S.bounds(getDisplay().workArea,state.corner,true));win.webContents.send('shelf:expanded',true);win.show();win.focus();}
else{cursorMode=false;win.webContents.send('shelf:expanded',false);collapseTimer=setTimeout(()=>{if(win&&!win.isDestroyed()&&!expanded){win.setBounds(S.bounds(getDisplay().workArea,state.corner,false));}},230);}
}
function scheduleAutoFold(){clearTimeout(blurTimer);if(!expanded||!state.autoFold||modalDepth||nativeDragging)return;blurTimer=setTimeout(()=>{if(expanded&&state.autoFold&&!modalDepth&&!nativeDragging&&!win.isFocused())setExpanded(false)},420);}
function itemFor(id){const item=state.items.find(x=>x.id===id);if(!item)throw Error('Item not found');return item;}

function snapshot(){return {...state,expanded,loadError,clips:clips.map(c=>({...c,kind:C.kind(c.text)})),clipError,clipUnlocked};}
function commitClips(next){if(clipError||!clipUnlocked)throw Error(clipError||'OS secure storage is unavailable');C.persist(clipFile,next,safeStorage);clips=next;win.webContents.send('shelf:state',snapshot());return snapshot();}
function commit(next){if(loadError)throw Error(loadError);S.save(file,next);state=next;win.webContents.send('shelf:state',snapshot());return snapshot();}
function validateSender(event){if(event.sender!==win.webContents||event.senderFrame!==event.sender.mainFrame)throw Error('Invalid sender');}
function handle(name,fn){ipcMain.handle('shelf:'+name,async(e,...args)=>{validateSender(e);try{return {ok:true,value:await fn(...args)}}catch(err){return {ok:false,error:err.message||String(err)}}});}
function registerShelfShortcut(){
 try {
  if(globalShortcut.register('CommandOrControl+Shift+Space',()=>setExpanded(!expanded,state.nearCursor)))return;
 } catch {
  // Native registration can throw as well as return false.
 }
 const mac=process.platform==='darwin';
 const key=mac?'Command':'Ctrl';
 const location=mac?'menu bar':'system tray';
 win.once('ready-to-show',()=>{
  dialog.showMessageBox({
   type:'warning',
   title:'FoldShelf',
   message:key+'+Shift+Space is unavailable',
   detail:'Another app may be using this shortcut. Open the FoldShelf menu in the '+location+' and choose “Open / close shelf”, or click the folded corner. To retry, free the shortcut and restart FoldShelf.',
   buttons:['OK']
  }).catch(()=>tray.setToolTip('FoldShelf — shortcut unavailable. Use the tray menu to open the shelf.'));
 });
}
function start(){file=path.join(app.getPath('userData'),'shelf.json');try{state=S.load(file)}catch(e){state=e.recovered??S.defaults();loadError=e.message;}
clipFile=path.join(app.getPath('userData'),'clips.encrypted.json');
try{clipUnlocked=!!safeStorage?.isEncryptionAvailable()&&!(process.platform==='linux'&&safeStorage?.getSelectedStorageBackend?.()==='basic_text')}catch{clipUnlocked=false}
try{resolveRemoval();if(clipUnlocked)clips=C.load(clipFile,safeStorage);else if(fs.existsSync(clipFile))clipError='Secure storage is unavailable; existing snippets are untouched.'}catch(e){clipError=e.message;clipUnlocked=false}
win=new BrowserWindow({...S.bounds(getDisplay().workArea,state.corner,false),show:false,icon:path.join(__dirname,'icon.png'),frame:false,transparent:true,backgroundColor:'#00000000',resizable:false,movable:false,alwaysOnTop:true,skipTaskbar:true,hasShadow:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
win.setAlwaysOnTop(true,'floating');win.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:false});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
win.on('blur',scheduleAutoFold);win.on('focus',()=>clearTimeout(blurTimer));win.loadFile(path.join(__dirname,'index.html'));win.once('ready-to-show',()=>win.showInactive());win.on('close',e=>{if(!quitting){e.preventDefault();setExpanded(false)}});
const icon=nativeImage.createFromPath(path.join(__dirname,process.platform==='darwin'?'tray.png':'icon.png'));if(process.platform==='darwin')icon.setTemplateImage(true);tray=new Tray(icon.resize({width:process.platform==='darwin'?18:24,height:process.platform==='darwin'?18:24}));tray.setToolTip('FoldShelf');tray.setContextMenu(Menu.buildFromTemplate([{label:'Open / close shelf',click:()=>setExpanded(!expanded)},{label:'Move to current display',click:()=>{displayId=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;setExpanded(expanded)}},{type:'separator'},{label:'Quit FoldShelf',click:()=>{quitting=true;app.quit()}}]));tray.on('click',()=>setExpanded(!expanded));
registerShelfShortcut();
screen.on('display-removed',()=>setExpanded(expanded,cursorMode));screen.on('display-metrics-changed',()=>setExpanded(expanded,cursorMode));
handle('get',snapshot);
handle('appearance',details=>{const next={...state,theme:details?.theme==='night'?'night':'paper',backdrop:['lagoon','dusk','sand','forest'].includes(details?.backdrop)?details.backdrop:state.backdrop,nearCursor:details?.nearCursor===true};return commit(next)});
handle('readClipboard',()=>{if(!clipUnlocked||clipError)throw Error(clipError||'OS secure storage is unavailable');const text=clipboard.readText();if(text.length>C.MAX_TEXT)throw Error('Clipboard exceeds 32,000 characters');return text});
handle('saveClip',data=>commitClips(C.upsert(clips,data,state.shelves)));
handle('deleteClip',id=>commitClips(C.remove(clips,id)));
handle('copyClip',(id,line)=>{const clip=C.find(clips,id);if(line!==undefined&&(!Number.isInteger(line)||line<0||line>=clip.text.split(/\r?\n/).length))throw Error('Invalid line');const text=line===undefined?clip.text:clip.text.split(/\r?\n/)[line];clipboard.writeText(text);commitClips(C.markUsed(clips,id));return true});

handle('selectShelf',id=>{
 const next=S.selectShelf(state,id);
 if(!loadError)return commit(next);
 state=next;
 win.webContents.send('shelf:state',snapshot());
 return snapshot();
});
handle('createShelf',details=>commit(S.createShelf(state,details)));
handle('editShelf',(id,details)=>commit(S.editShelf(state,id,details)));
handle('removeShelf',id=>{
 if(loadError)throw Error(loadError);
 const next=S.removeShelf(state,id);
 if(clipError||(!clipUnlocked&&fs.existsSync(clipFile)))throw Error('Unlock saved snippets before removing a shelf');
 if(!clips.some(c=>c.shelfId===id))return commit(next);
 try {
  clips=removal.remove(file,clipFile,id,state,next,clips,safeStorage);
 } catch(error) {
  try {resolveRemoval()} catch(recoveryError) {
   win.webContents.send('shelf:state',snapshot());
   throw recoveryError;
  }
  throw error;
 }
 state=next;
 try {resolveRemoval()} catch {
  clipError=loadError='Shelf removed. Cleanup is pending. Restart FoldShelf before editing.';
 }
 win.webContents.send('shelf:state',snapshot());
 return snapshot();
});
handle('moveTo',(id,target,before)=>commit(S.moveTo(state,id,target,before)));
handle('customizePin',(id,details)=>commit(S.customizePin(state,id,details)));
handle('thumbnail',async id=>{const item=itemFor(id);if(item.kind!=='file'||!fs.existsSync(item.path))return null;
try{let image;if(/\.(png|jpe?g|gif|webp|bmp|tiff?)$/i.test(item.path)&&nativeImage.createThumbnailFromPath){try{image=await nativeImage.createThumbnailFromPath(item.path,{width:72,height:72})}catch{}}
if(!image||image.isEmpty())image=await app.getFileIcon(item.path,{size:'normal'});
return image&&!image.isEmpty()?image.resize({width:64,height:64}).toDataURL():null;
}catch{return null}});
handle('autoFold',enabled=>{if(typeof enabled!=='boolean')throw Error('Invalid setting');return commit({...state,autoFold:enabled})});
ipcMain.on('shelf:dragOut',(e,id)=>{try{validateSender(e);const item=itemFor(id);if(!fs.existsSync(item.path))throw Error('This item is no longer available');nativeDragging=true;e.sender.startDrag({file:item.path,icon:nativeImage.createFromPath(path.join(__dirname,'icon.png')).resize({width:48,height:48})});}catch(err){if(e.sender===win.webContents)e.sender.send('shelf:notice',err.message||String(err));}finally{nativeDragging=false;scheduleAutoFold()}});
handle('toggle',next=>{setExpanded(next);return snapshot()});handle('corner',corner=>{if(!S.CORNERS.includes(corner))throw Error('Unknown corner');commit({...state,corner});setExpanded(expanded);return snapshot()});
handle('choose',async (kind,shelfId)=>{if(!['file','folder'].includes(kind))throw Error('Invalid type');modalDepth++;try{const result=await dialog.showOpenDialog(win,{properties:[kind==='folder'?'openDirectory':'openFile','multiSelections']});return result.canceled?{state:snapshot(),added:0,skipped:0}:add(result.filePaths,shelfId)}finally{modalDepth--;scheduleAutoFold()}});
handle('pin',(paths,shelfId)=>{if(!Array.isArray(paths)||paths.length>100)throw Error('Drop up to 100 items at a time');return add(paths,shelfId)});
handle('remove',id=>commit(S.remove(state,id)));handle('move',(id,delta)=>commit(S.move(state,id,delta)));
handle('open',async id=>{const item=state.items.find(x=>x.id===id);if(!item)throw Error('Item not found');const error=await shell.openPath(item.path);if(error)throw Error('Could not open this item. It may have moved or been deleted.');if(!loadError&&state.items.some(x=>x.id===id))commit(S.markUsed(state,id));return true});
handle('reveal',id=>{const item=state.items.find(x=>x.id===id);if(!item)throw Error('Item not found');if(!fs.existsSync(item.path))throw Error('Item no longer exists');shell.showItemInFolder(item.path);if(!loadError)commit(S.markUsed(state,id));return true});
handle('quit',()=>{quitting=true;app.quit()});
if(process.platform==='darwin')app.dock?.hide();
}
function add(paths,shelfId=state.activeShelf){const result=S.pin(state,paths,fs.statSync,shelfId);if(result.added)commit(result.state);return {...result,state:snapshot()};}
app.on('will-quit',()=>{quitting=true;globalShortcut.unregisterAll();});app.on('before-quit',()=>{quitting=true});app.on('window-all-closed',()=>app.quit());
