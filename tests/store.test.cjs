const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const S=require('../src/store.cjs');
test('pinning files and folders preserves originals and skips duplicates/missing',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fold-'));try{const f=path.join(dir,'report.txt');fs.writeFileSync(f,'safe');const r=S.pin(S.defaults(),[f,dir,f,path.join(dir,'missing'),'relative']);assert.equal(r.added,2);assert.equal(r.skipped,3);assert.equal(r.state.items[1].kind,'folder');const next=S.remove(r.state,r.state.items[0].id);assert.equal(next.items.length,1);assert.equal(fs.readFileSync(f,'utf8'),'safe');}finally{fs.rmSync(dir,{recursive:true,force:true})}});
test('atomic persistence and order',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fold-'));try{const f=path.join(dir,'data.json');const state=S.pin(S.defaults(),['/x','/y'],()=>({isFile:()=>true,isDirectory:()=>false})).state;const moved=S.move(state,state.items[1].id,-1);S.save(f,moved);assert.deepEqual(S.load(f),moved);fs.writeFileSync(f,'broken');assert.throws(()=>S.load(f),/not been modified/);assert.equal(fs.readFileSync(f,'utf8'),'broken');}finally{fs.rmSync(dir,{recursive:true,force:true})}});
test('all corners use work area including negative monitor coordinates',()=>{const a={x:-1440,y:25,width:1440,height:875};assert.deepEqual(S.bounds(a,'bottom-right',false),{x:-76,y:824,width:76,height:76});assert.deepEqual(S.bounds(a,'top-left',true),{x:-1440,y:25,width:510,height:650});assert.deepEqual(S.bounds(a,'bottom-left',true),{x:-1440,y:250,width:510,height:650});assert.deepEqual(S.bounds(a,'top-right',false),{x:-76,y:25,width:76,height:76})});
test('Windows duplicate paths ignore case; other platforms retain case',()=>{assert.equal(S.equivalent('C:\\One','c:\\one','win32'),true);assert.equal(S.equivalent('/One','/one','darwin'),false)});

test('v0.1 pin format upgrades without losing pins; auto-fold preference persists',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fold-'));try{const f=path.join(dir,'shelf.json');fs.writeFileSync(f,JSON.stringify({version:1,corner:'top-left',items:[{id:'old',path:path.join(dir,'memo.txt'),kind:'file'}]}));const old=S.load(f);assert.equal(old.autoFold,true);assert.equal(old.items[0].id,'old');S.save(f,{...old,autoFold:false});assert.equal(S.load(f).autoFold,false);assert.equal(S.load(f).items[0].id,'old')}finally{fs.rmSync(dir,{recursive:true,force:true})}});
test('shelf migration, cross-shelf move, reorder and recents retain original references',()=>{
 let st=S.defaults();const fake=()=>({isFile:()=>true,isDirectory:()=>false});
 st=S.pin(st,['/a','/b'],fake,'personal').state;st=S.pin(st,['/c'],fake,'work').state;
 const [a,b,c]=st.items;st=S.moveTo(st,c.id,'personal',a.id);assert.deepEqual(st.items.map(i=>i.id),[c.id,a.id,b.id]);
 st=S.moveTo(st,a.id,'projects');assert.equal(st.items.find(i=>i.id===a.id).shelfId,'projects');
 st=S.markUsed(st,a.id,100);st=S.markUsed(st,b.id,200);st=S.customizePin(st,a.id,{icon:'star',color:'violet'});assert.equal(st.items.find(i=>i.id===a.id).icon,'star');
 st=S.removeShelf(st,'projects');assert.equal(st.items.find(i=>i.id===a.id).shelfId,'personal');assert.equal(st.items.find(i=>i.id===a.id).lastUsed,100);assert.equal(st.items.length,3);
 assert.throws(()=>S.removeShelf(st,'personal'));assert.throws(()=>S.moveTo(st,a.id,'missing'));assert.throws(()=>S.moveTo(st,a.id,'work',b.id));
 st=S.createShelf(st,{name:'Design',color:'blue',icon:'book'});const id=st.activeShelf;assert.equal(st.shelves.find(x=>x.id===id).name,'Design');
 st=S.editShelf(st,id,{name:'Design studio',color:'rose'});assert.equal(st.shelves.find(x=>x.id===id).name,'Design studio');assert.throws(()=>S.createShelf(st,{name:'work'}));
});

test('damaged stores preserve exact bytes and never replace existing recovery files', t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fold-recovery-'));
 t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
 const file = path.join(dir,'shelf.json');
 const base = S.pin(S.defaults(),[dir]).state;
 const pin = base.items[0];
 for (const bad of [null, pin, {...pin,id:'other',path:'relative'}, {...pin,id:'other',kind:'unknown'}]) {
  const bytes = Buffer.from(JSON.stringify({...base,items:[pin,bad]},null,2));
  fs.writeFileSync(file,bytes);
  assert.throws(() => S.load(file), error => {
   assert.deepEqual(error.recovered.items,[pin]);
   return /read-only/.test(error.message);
  });
  const copies = fs.readdirSync(dir).filter(name => name.startsWith('shelf.json.recovery-'));
  const copy = copies.find(name => fs.readFileSync(path.join(dir,name)).equals(bytes));
  assert.ok(copy);
  assert.throws(() => S.load(file),/Recovery copy/);
  assert.equal(fs.readdirSync(dir).length,copies.length+1);
  fs.writeFileSync(path.join(dir,copy),'earlier backup');
  assert.throws(() => S.load(file),/Could not create/);
  assert.equal(fs.readFileSync(path.join(dir,copy),'utf8'),'earlier backup');
  assert.deepEqual(fs.readFileSync(file),bytes);
 }
});

test('legacy files migrate while unsupported versions and broken shelf links fail closed', t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fold-format-'));
 t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
 const file = path.join(dir,'shelf.json');
 const pin = {id:'old',path:dir,kind:'folder'};
 for (const version of [undefined,1,2]) {
  S.save(file,{version,items:[pin]});
  assert.equal(S.load(file).items[0].shelfId,'personal');
 }
 const base = S.defaults();
 for (const store of [{...base,version:4},{...base,version:null},{...base,shelves:[null]},
  {...base,items:[{...pin,shelfId:'missing'}]}]) {
  S.save(file,store);
  assert.throws(() => S.load(file),/read-only/);
 }
});

test('a partial recovery write can be retried on restart', t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fold-retry-'));
 t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
 const file = path.join(dir,'shelf.json');
 const original = Buffer.from([0xff,0x00,0x7b]);
 fs.writeFileSync(file,original);
 const write = fs.writeFileSync;
 const fault = t.mock.method(fs,'writeFileSync',(target,data,options) => {
  write(target,data.subarray(0,1),options);
  throw Error('Disk full');
 });
 assert.throws(() => S.load(file),/Could not create/);
 fault.mock.restore();
 assert.deepEqual(fs.readdirSync(dir),['shelf.json']);
 assert.throws(() => S.load(file),/Recovery copy/);
 const backup = fs.readdirSync(dir).find(name => name.includes('.recovery-'));
 assert.deepEqual(fs.readFileSync(path.join(dir,backup)),original);
 assert.deepEqual(fs.readFileSync(file),original);
});
