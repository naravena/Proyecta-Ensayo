import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv,randomBytes} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createClient} from '@libsql/client';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decryptImport,executeImport,ImportError} from '../sealed-import.mjs';

function seal(sql) {
 const key=randomBytes(32),iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from('proyecta-initial-import-v1'));
 const encrypted=Buffer.concat([cipher.update(gzipSync(sql)),cipher.final()]);
 return {key:key.toString('base64'),envelope:{version:1,algorithm:'aes-256-gcm',iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:encrypted.toString('base64')}};
}

test('authenticated decryption preserves Unicode, quotes and multiline SQL',()=>{
 const sql="SELECT 'Prueba áéíóú, ''comillas''';\nSELECT 2;";
 const {key,envelope}=seal(sql);assert.equal(decryptImport(envelope,key),sql);
});

test('wrong key and tampered encrypted data fail without disclosing contents',()=>{
 const {key,envelope}=seal("SELECT 'PRIVATE TEST CONTENT';");
 const damaged=Buffer.from(envelope.ciphertext,'base64');damaged[0]^=1;
 for(const [data,password] of [[envelope,randomBytes(32).toString('base64')],[{...envelope,ciphertext:damaged.toString('base64')},key]]) {
  assert.throws(()=>decryptImport(data,password),error=>error instanceof ImportError && !error.message.includes('PRIVATE TEST CONTENT') && !error.message.includes(password));
 }
 assert.throws(()=>decryptImport({...envelope,version:2},key),ImportError);
 assert.throws(()=>decryptImport(envelope,'invalid-key'),ImportError);
});

test('decompression refuses oversized private payloads',()=>{
 const {key,envelope}=seal('x'.repeat(16*1024*1024+1));
 assert.throws(()=>decryptImport(envelope,key),ImportError);
});

test('decrypted SQL executes against real libSQL; wrong key never writes and repeats preserve data',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'proyecta-encrypted-'));
 const client=createClient({url:pathToFileURL(join(dir,'test.db')).href});
 t.after(async()=>{client.close();await rm(dir,{recursive:true,force:true});});
 const {key,envelope}=seal("CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY,deleted_at TEXT); INSERT OR IGNORE INTO songs VALUES ('test-song',NULL);");
 await assert.rejects(executeImport(client,envelope,randomBytes(32).toString('base64')),ImportError);
 assert.equal((await client.execute("SELECT count(*) AS n FROM sqlite_schema WHERE name='songs'")).rows[0].n,0);
 assert.equal(await executeImport(client,envelope,key),1);
 assert.equal(await executeImport(client,envelope,key),1);
});
