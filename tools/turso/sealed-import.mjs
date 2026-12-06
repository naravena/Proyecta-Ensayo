import { createDecipheriv } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const AAD = Buffer.from('proyecta-initial-import-v1');
export class ImportError extends Error {}

function decode(value, length) {
  if(typeof value !== 'string') throw new ImportError('Formato de carga no válido.');
  const bytes=Buffer.from(value,'base64');
  if(bytes.toString('base64')!==value || (length && bytes.length!==length)) throw new ImportError('Formato de carga o clave no válido.');
  return bytes;
}

export function decryptImport(envelope, encodedKey) {
  if(envelope?.version!==1 || envelope.algorithm!=='aes-256-gcm' || typeof envelope.ciphertext!=='string' || envelope.ciphertext.length>2*1024*1024) throw new ImportError('Formato de carga no válido.');
  const key=decode(encodedKey?.trim(),32);
  const iv=decode(envelope.iv,12),tag=decode(envelope.tag,16),ciphertext=decode(envelope.ciphertext);
  try {
    const decipher=createDecipheriv('aes-256-gcm',key,iv);
    decipher.setAAD(AAD);decipher.setAuthTag(tag);
    const compressed=Buffer.concat([decipher.update(ciphertext),decipher.final()]);
    const sql=gunzipSync(compressed,{maxOutputLength:16*1024*1024}).toString('utf8');
    if(!sql.trim()) throw new Error('Empty payload');
    return sql;
  } catch {
    // Never reveal SQL, lyrics, SDK requests or credentials through an error.
    throw new ImportError('No se pudo abrir la carga cifrada. Revisa el secreto PROYECTA_IMPORT_KEY.');
  } finally {key.fill(0);}
}

export async function executeImport(client,envelope,key) {
  const sql=decryptImport(envelope,key);
  // The trusted one-off SQL makes all persistent writes in one atomic INSERT.
  // executeMultiple sends the whole script through a single connection, including
  // its temporary tables/triggers. No private SQL is written to disk or logs.
  await client.executeMultiple(sql);
  const {rows}=await client.execute('SELECT count(*) AS total FROM songs WHERE deleted_at IS NULL');
  return Number(rows[0].total);
}
