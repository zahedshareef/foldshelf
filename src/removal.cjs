// The atomic shelf.json rename commits deletion. Until then the encrypted
// journal holds the previous snippets so a restart can undo their move.
const {isDeepStrictEqual} = require('node:util');
const fs = require('node:fs');
const S = require('./store.cjs');
const C = require('./clips.cjs');

function recover(file, clipFile, state, storage) {
 const journal = clipFile + '.removal';
 let bytes;
 try {
  bytes = fs.readFileSync(journal);
 } catch (error) {
  if (error.code === 'ENOENT') return;
  throw error;
 }
 if (!state || !storage || !fs.existsSync(file) || !fs.existsSync(clipFile)) throw Error('Cannot resolve pending shelf removal');
 const envelope = JSON.parse(bytes);
 if (envelope.version !== 1) throw Error('Unknown removal format');
 const {id, previous} = JSON.parse(storage.decryptString(Buffer.from(envelope.encrypted,'base64')));
 if (typeof id !== 'string' || id === 'personal' || !Array.isArray(previous))
  throw Error('Invalid removal record');
 const current = C.load(clipFile,storage);
 const relocated = C.relocate(previous,id);
 const committed = !state.shelves.some(s => s.id === id);
 if (!isDeepStrictEqual(current,relocated)) {
  if (committed || !isDeepStrictEqual(current,previous))
   throw Error('Unexpected snippet data during recovery');
 } else if (!committed) {
  C.persist(clipFile,previous,storage);
 }
 fs.unlinkSync(journal);
}

function remove(file, clipFile, id, state, next, clips, storage) {
 const journal = clipFile + '.removal';
 const relocated = C.relocate(clips,id);
 const encrypted = storage.encryptString(JSON.stringify({id,previous:clips})).toString('base64');
 // Default shelves can exist in memory before the first shelf file is saved.
 if (!fs.existsSync(file)) S.save(file,state);
 S.save(journal,{version:1,encrypted});
 C.persist(clipFile,relocated,storage);
 S.save(file,next);
 return relocated;
}

module.exports = {recover,remove};
