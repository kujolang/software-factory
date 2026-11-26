import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {command,digest,event,events,files,materialize,snapshot} from '../factory/core.mjs';

test('incremental hashing preserves the legacy source identity, including empty trees',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'factory-digest-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const legacy=()=>createHash('sha256').update(files(dir).map(name=>name+'\0'+fs.readFileSync(path.join(dir,name)).toString('base64')).join('\n')).digest('hex');
 assert.equal(digest(dir),legacy());
 fs.mkdirSync(path.join(dir,'nested'));
 fs.writeFileSync(path.join(dir,'nested','ß.bin'),Buffer.from([0,255,10]));
 fs.writeFileSync(path.join(dir,'empty'),'');
 fs.writeFileSync(path.join(dir,'chunks.bin'),Buffer.alloc(2*48*1024+2,0xfe));
 assert.equal(digest(dir),legacy());
});

test('subprocess capture retains at most the raw-byte limit on either stream',async()=>{
 for(const stream of ['stdout','stderr']){
  const result=await command(process.execPath,['-e',`process.${stream}.write('x'.repeat(65536))`],{maxBytes:128});
  assert.equal(result.reason,'output_limit');
  assert.equal(stream==='stdout'?result.out:result.err,'x'.repeat(128));
 }
});

test('subprocess capture preserves a UTF-8 code point across pipe chunks',async()=>{
 const result=await command(process.execPath,['-e','process.stdout.write(Buffer.from([0xe2]));setTimeout(()=>process.stdout.write(Buffer.from([0x82,0xac])),50)'],{maxBytes:3});
 assert.equal(result.code,0);
 assert.equal(result.reason,'');
 assert.equal(result.out,'€');
});

test('proposal validation and existing files survive an invalid bundle',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'factory-proposal-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'public'));
 fs.writeFileSync(path.join(dir,'server.mjs'),'prior');
 const allow=()=>true;
 assert.throws(()=>materialize(dir,{files:[
  {path:'server.mjs',content:'replacement'},
  {path:'public',content:'would replace a directory'},
 ]},allow),/Unsafe proposal artifact/);
 assert.throws(()=>materialize(dir,{files:[
  {path:'server.mjs',content:'one'},
  {path:'SERVER.mjs',content:'two'},
 ]},allow),/Conflicting proposal paths/);
 assert.equal(fs.readFileSync(path.join(dir,'server.mjs'),'utf8'),'prior');
 assert.deepEqual(fs.readdirSync(dir).sort(),['public','server.mjs']);
 materialize(dir,{files:[{path:'server.mjs',content:'revised'}]},allow);
 assert.equal(fs.readFileSync(path.join(dir,'server.mjs'),'utf8'),'revised');
});

test('journal preserves multibyte records and rejects an incomplete end',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'factory-journal-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const first=event(dir,'task.started',{summary:'資料'.repeat(2048)});
 const next=event(dir,'task.completed',{summary:'delivered'});
 assert.equal(next.seq,2);
 assert.deepEqual(events(dir),[first,next]);
 assert.throws(()=>event(dir,'ignored',{seq:2}),/override journal identity/);
 fs.appendFileSync(path.join(dir,'events.jsonl'),'{"schema":');
 assert.throws(()=>event(dir,'task.started'),/incomplete record/);
 assert.ok(fs.readFileSync(path.join(dir,'events.jsonl'),'utf8').endsWith('{"schema":'));
});

test('candidate snapshot preserves the legacy text within the provider input budget',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'factory-snapshot-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'app.mjs'),'資料');
 fs.writeFileSync(path.join(dir,'input.sqlite'),Buffer.alloc(1_000_001));
 assert.equal(snapshot(dir),'\n--- app.mjs ---\n資料');
 fs.writeFileSync(path.join(dir,'notes.md'),Buffer.alloc(1_000_001,0x61));
 assert.throws(()=>snapshot(dir),/byte budget/);
});
