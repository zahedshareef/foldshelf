const fs=require('node:fs'); const path=require('node:path'); const {randomUUID,createHash}=require('node:crypto');
const CORNERS=['bottom-right','bottom-left','top-right','top-left'];
const COLORS=['sage','blue','amber','rose','violet','slate'];
const ICONS=['folder','briefcase','home','star','book','code','file','image','music'];
const initialShelves=()=>[{id:'personal',name:'Personal',color:'sage',icon:'home'},{id:'work',name:'Work',color:'blue',icon:'briefcase'},{id:'projects',name:'Projects',color:'amber',icon:'code'}];
const defaults=()=>({version:3,corner:'bottom-right',autoFold:true,theme:'paper',backdrop:'lagoon',nearCursor:false,activeShelf:'personal',shelves:initialShelves(),items:[]});
function equivalent(a,b,platform=process.platform){return platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;}
const nameFor=x=>typeof x==='string'?x.trim().slice(0,32):'';
function validate(raw){
 if(!raw||!Array.isArray(raw.items))throw Error('Invalid shelf data');
 const seen=new Set();const shelves=Array.isArray(raw.shelves)?raw.shelves.filter(x=>x&&typeof x.id==='string'&&x.id.trim()&&x.id.length<=100&&nameFor(x.name)&&!['all','recent'].includes(x.id)&&!seen.has(x.id)&&(seen.add(x.id),true)).map(x=>({id:x.id,name:nameFor(x.name),color:COLORS.includes(x.color)?x.color:'sage',icon:ICONS.includes(x.icon)?x.icon:'folder'})):initialShelves();
 if(!shelves.some(x=>x.id==='personal'))shelves.unshift(initialShelves()[0]);
 const ids=new Set(shelves.map(x=>x.id)),pinIds=new Set();
 const items=raw.items.filter(x=>x&&typeof x.id==='string'&&x.id.trim()&&!pinIds.has(x.id)&&typeof x.path==='string'&&path.isAbsolute(x.path)&&!x.path.includes('\0')&&['file','folder'].includes(x.kind)&&(pinIds.add(x.id),true)).map(x=>({id:x.id,path:x.path,name:path.basename(x.path)||x.path,kind:x.kind,shelfId:ids.has(x.shelfId)?x.shelfId:'personal',lastUsed:Number.isFinite(x.lastUsed)&&x.lastUsed>=0?x.lastUsed:0,icon:ICONS.includes(x.icon)?x.icon:null,color:COLORS.includes(x.color)?x.color:null}));
 return {version:3,theme:['paper','night'].includes(raw.theme)?raw.theme:'paper',backdrop:['lagoon','dusk','sand','forest'].includes(raw.backdrop)?raw.backdrop:'lagoon',nearCursor:raw.nearCursor===true,corner:CORNERS.includes(raw.corner)?raw.corner:'bottom-right',autoFold:raw.autoFold!==false,activeShelf:ids.has(raw.activeShelf)?raw.activeShelf:'personal',shelves,items};
}
function recoveryCopy(file, bytes) {
 const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
 const backup = file + '.recovery-' + digest;
 const temp = backup + '.' + randomUUID();
 try {
  fs.writeFileSync(temp, bytes, {flag:'wx', mode:0o600});
  // Publish only a complete copy, without replacing an existing file.
  try {
   fs.linkSync(temp, backup);
  } catch (error) {
   if (error.code !== 'EEXIST' || !fs.readFileSync(backup).equals(bytes)) throw error;
  }
 } finally {
  try { fs.unlinkSync(temp); } catch {}
 }
 return path.basename(backup);
}

function load(file) {
 let bytes;
 try {
  bytes = fs.readFileSync(file);
 } catch (cause) {
  if (cause.code === 'ENOENT') return defaults();
  throw new Error('Shelf is read-only. Could not read shelf.json.', {cause});
 }

 let recovered;
 try {
  const raw = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  if (raw && Object.hasOwn(raw, 'version') && ![1,2,3].includes(raw.version))
   throw Error('Unsupported shelf version.');
  const state = validate(raw);
  const shelvesInvalid = raw.shelves === undefined ? raw.version === 3 :
   !Array.isArray(raw.shelves) || raw.shelves.length !== state.shelves.length ||
   !raw.shelves.some(s => s?.id === 'personal');
  const orphan = state.items.length === raw.items.length && state.items.some((pin, index) => {
   const original = raw.items[index];
   return (raw.version === 3 || original.shelfId !== undefined) && original.shelfId !== pin.shelfId;
  });
  if (!shelvesInvalid && !orphan && state.items.length === raw.items.length) return state;
  recovered = state;
  throw Error('Invalid shelf or pin records.');
 } catch (cause) {
  let message = 'Shelf is read-only. Your saved file has not been modified.';
  try {
   message += ' Recovery copy beside shelf.json: ' + recoveryCopy(file, bytes);
  } catch {
   message += ' Could not create a recovery copy.';
  }
  throw Object.assign(new Error(message, {cause}), {recovered});
 }
}
function save(file,state){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.tmp-'+randomUUID();try{fs.writeFileSync(tmp,JSON.stringify(state,null,2),{mode:0o600});fs.renameSync(tmp,file);}finally{try{fs.unlinkSync(tmp)}catch{}}}
function shelf(state,id){const x=state.shelves.find(s=>s.id===id);if(!x)throw Error('Shelf not found');return x;}
function pin(state,paths,stat=fs.statSync,shelfId=state.activeShelf){shelf(state,shelfId);let items=[...state.items],added=0,skipped=0;for(const raw of paths){if(typeof raw!=='string'||!path.isAbsolute(raw)||raw.length>32768){skipped++;continue;}const p=path.normalize(raw);if(items.some(x=>equivalent(x.path,p))){skipped++;continue;}try{const s=stat(p);if(!s.isFile()&&!s.isDirectory()){skipped++;continue;}items.push({id:randomUUID(),path:p,name:path.basename(p)||p,kind:s.isDirectory()?'folder':'file',shelfId,lastUsed:0,icon:null,color:null});added++;}catch{skipped++;}}return {state:{...state,items},added,skipped};}
function remove(state,id){return {...state,items:state.items.filter(x=>x.id!==id)};}
function move(state,id,delta){const items=[...state.items];const i=items.findIndex(x=>x.id===id);if(i<0||![-1,1].includes(delta))return state;let j=i+delta;while(j>=0&&j<items.length&&items[j].shelfId!==items[i].shelfId)j+=delta;if(j<0||j>=items.length)return state;[items[i],items[j]]=[items[j],items[i]];return {...state,items};}
function updatePin(state,id,changes){if(!state.items.some(x=>x.id===id))throw Error('Pin not found');return {...state,items:state.items.map(x=>x.id===id?{...x,...changes}:x)};}
function moveTo(state,id,target,before=null){shelf(state,target);const item=state.items.find(x=>x.id===id);if(!item)throw Error('Pin not found');if(id===before)return state;const items=state.items.filter(x=>x.id!==id);const j=before===null?items.length:items.findIndex(x=>x.id===before&&x.shelfId===target);if(j<0)throw Error('Target pin not found');items.splice(j,0,{...item,shelfId:target});return {...state,items};}
function createShelf(state,details){if(state.shelves.length>=20)throw Error('Up to 20 shelves');const name=nameFor(details?.name);if(!name)throw Error('Enter a shelf name');if(state.shelves.some(x=>x.name.toLowerCase()===name.toLowerCase()))throw Error('Shelf name already exists');const id=randomUUID();return {...state,activeShelf:id,shelves:[...state.shelves,{id,name,color:COLORS.includes(details.color)?details.color:'sage',icon:ICONS.includes(details.icon)?details.icon:'folder'}]};}
function editShelf(state,id,details){shelf(state,id);const name=nameFor(details?.name);if(!name)throw Error('Enter a shelf name');if(state.shelves.some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase()))throw Error('Shelf name already exists');return {...state,shelves:state.shelves.map(x=>x.id===id?{id,name,color:COLORS.includes(details.color)?details.color:x.color,icon:ICONS.includes(details.icon)?details.icon:x.icon}:x)};}
function removeShelf(state,id){shelf(state,id);if(id==='personal')throw Error('The original Personal shelf cannot be removed');return {...state,activeShelf:state.activeShelf===id?'personal':state.activeShelf,shelves:state.shelves.filter(x=>x.id!==id),items:state.items.map(x=>x.shelfId===id?{...x,shelfId:'personal'}:x)};}
function selectShelf(state,id){shelf(state,id);return {...state,activeShelf:id};}
function customizePin(state,id,details){return updatePin(state,id,{icon:ICONS.includes(details?.icon)?details.icon:null,color:COLORS.includes(details?.color)?details.color:null});}
function markUsed(state,id,now=Date.now()){return updatePin(state,id,{lastUsed:now});}
function bounds(work,corner,expanded){const w=Math.min(work.width,expanded?510:76),h=Math.min(work.height,expanded?650:76);return {x:Math.round(corner.endsWith('right')?work.x+work.width-w:work.x),y:Math.round(corner.startsWith('bottom')?work.y+work.height-h:work.y),width:Math.round(w),height:Math.round(h)};}
module.exports={CORNERS,COLORS,ICONS,defaults,load,save,pin,remove,move,bounds,equivalent,moveTo,createShelf,editShelf,removeShelf,selectShelf,customizePin,markUsed};
