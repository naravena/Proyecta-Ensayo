import { readFile } from 'node:fs/promises';
import { createClient } from '@libsql/client';
import { executeImport, ImportError } from './sealed-import.mjs';

let client;
try {
  const url=process.env.TURSO_DATABASE_URL?.trim();
  const authToken=process.env.TURSO_AUTH_TOKEN?.trim();
  const key=process.env.PROYECTA_IMPORT_KEY?.trim();
  if(url!=='libsql://proyecta-dev-naravena.aws-eu-west-1.turso.io') throw new ImportError('La carga inicial solo está preparada para proyecta-dev.');
  if(!authToken || !key) throw new ImportError('Guarda los secretos TURSO_AUTH_TOKEN y PROYECTA_IMPORT_KEY en el repositorio.');
  const envelope=JSON.parse(await readFile(new URL('../../database/imports/proyecta-inicial.enc.json',import.meta.url),'utf8'));
  client=createClient({url,authToken});
  const total=await executeImport(client,envelope,key);
  console.log(`Carga inicial completada. Canciones activas en la base: ${total}. Las canciones ya existentes se han conservado.`);
} catch(error) {
  console.error(error instanceof ImportError ? error.message : 'No se pudo confirmar la carga. Revisa el estado de la base, los permisos del token y la conexión. La operación se puede repetir sin duplicar canciones.');
  process.exitCode=1;
} finally {client?.close();}
