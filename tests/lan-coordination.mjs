import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../web');
const server = createServer(async (req, res) => {
  if (req.url === '/') { res.end('<div id="app"></div><dialog id="modal"></dialog><div id="toast"></div><div id="activity"></div>'); return; }
  if (!/^\/[a-z-]+\.(js|css)$/.test(req.url)) { res.writeHead(404).end(); return; }
  try { res.setHeader('content-type', req.url.endsWith('.css') ? 'text/css' : 'text/javascript'); res.end(await readFile(resolve(root, req.url.slice(1)))); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({headless: true});
let failed = 0;
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.calls = [];
    window.__TAURI__ = { core: { invoke: (name, args) => new Promise((resolve, reject) => window.calls.push({name, args, resolve, reject})) } };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  let evidenceDir;
  async function run(name, fn) {
    try { await fn(); console.log(`PASS ${name}`); }
    catch (e) {
      failed++;
      evidenceDir ||= await mkdtemp(resolve(tmpdir(), 'proyecta-regression-'));
      const image = resolve(evidenceDir, `fallo-${failed}.png`);
      await writeFile(resolve(evidenceDir, `fallo-${failed}.txt`), String(e.stack || e), 'utf8');
      await page.screenshot({path:image}).catch(()=>{});
      console.error(`FAIL ${name}: ${String(e.message).split('\n')[0]} · evidencia: ${image}`);
    }
  }
  await page.evaluate(async () => {
    window.m = await import('/connections.js'); window.s = (await import('/state.js')).state;
    window.reset = tab => { window.calls.length = 0; window.s.tab = tab; window.s.lanSession = { connected:true, role:'remote', hostLabel:'test' }; window.s.remote = {loading:false,pending:false,error:'',snapshot:{version:1,blankMode:'none',service:[]}}; window.s.viewer = {loading:false,error:'',snapshot:{version:1,blankMode:'none',service:[]}}; };
  });
  await run('un fallo aislado no muestra error', async () => {
    const result = await page.evaluate(async () => { reset('live'); const p=m.refreshRemoteState({quiet:true},()=>{}); calls[0].reject('fallo'); await p; return s.remote.error; });
    assert.equal(result, '');
  });
  await run('una sola consulta por vista', async () => {
    const result = await page.evaluate(async () => { reset('viewer'); const a=m.refreshViewerState({quiet:true},()=>{}); const b=m.refreshViewerState({quiet:true},()=>{}); const count=calls.length; calls.forEach(c=>c.resolve({version:1,blankMode:'none',service:[]})); await Promise.all([a,b]); return count; });
    assert.equal(result, 1);
  });
  await run('respuesta anterior no modifica nueva sesión', async () => {
    const result = await page.evaluate(async () => { reset('live'); const p=m.refreshRemoteState({quiet:true},()=>{}); s.lanSession={connected:true,role:'remote',hostLabel:'nueva'}; s.remote={loading:false,pending:false,error:'',snapshot:{version:8,blankMode:'none',service:[]}}; calls[0].resolve({version:2,blankMode:'none',service:[]}); await p; return s.remote.snapshot.version; });
    assert.equal(result, 8);
  });
  await run('desconexión persistente y recuperación', async () => {
    const result = await page.evaluate(async () => {
      reset('live'); let renders=0; const render=()=>renders++;
      for (let i=0;i<2;i++) { const p=m.refreshRemoteState({quiet:true},render); calls.at(-1).reject('desconectado'); await p; }
      const disconnected={ error:s.remote.error, status:s.remote.connectionState, renders };
      const p=m.refreshRemoteState({quiet:true},render); calls.at(-1).resolve({version:1,blankMode:'none',service:[]}); await p;
      return { disconnected, recovered:{ error:s.remote.error,status:s.remote.connectionState,renders } };
    });
    assert.match(result.disconnected.error,/No se pudo conectar/);
    assert.equal(result.disconnected.status,'reconnecting');
    assert.equal(result.disconnected.renders,0, 'El estado de conexión no debe reconstruir la pantalla');
    assert.equal(result.recovered.status,'connected');
    assert.equal(result.recovered.error,'');
    assert.equal(result.recovered.renders,0);
  });
  await run('respuesta después de cambiar pestaña se descarta', async () => {
    const result = await page.evaluate(async () => { reset('viewer'); const p=m.refreshViewerState({quiet:true},()=>{}); s.tab='library'; calls[0].resolve({version:9,blankMode:'none',service:[]}); await p; return s.viewer.snapshot.version; });
    assert.equal(result,1);
  });
  await run('controles accesibles al final del servicio', async () => {
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(async () => {
      const link=document.createElement('link'); link.rel='stylesheet'; link.href='/styles.css'; document.head.append(link); await new Promise((resolve,reject)=>{link.onload=resolve; link.onerror=reject;});
      const {remoteMarkup}=await import('/remote.js'); const {shell}=await import('/shell.js');
      reset('live'); s.remote.snapshot={version:1,hostLabel:'test',serviceName:'Ensayo',blankMode:'none',live:{entryId:'e0',slideIndex:0},preview:null,service:Array.from({length:20},(_,i)=>({id:`e${i}`,title:`Elemento ${i}`,slides:[{body:'Prueba'}]}))};
      document.querySelector('#app').innerHTML=shell(remoteMarkup());
      await new Promise(resolve => document.fonts.ready.then(resolve));
      const scroll=document.querySelector('#shell-scroll'); scroll.scrollTop=scroll.scrollHeight;
    });
    const result=await page.evaluate(() => { const dock=document.querySelector('.remote-controls-dock').getBoundingClientRect(); const nav=document.querySelector('.bottom-nav').getBoundingClientRect(); const last=document.querySelector('[data-remote-entry="e19"]').getBoundingClientRect(); return {dockTop:dock.top,dockBottom:dock.bottom,navTop:nav.top,lastTop:last.top,lastBottom:last.bottom,scroll:document.querySelector('#shell-scroll').scrollTop}; });
    assert(result.scroll > 0, 'El contenedor debe desplazarse');
    assert(result.dockTop >= 0 && result.dockBottom <= result.navTop, `barra fuera de pantalla: ${JSON.stringify(result)}`);
    assert(result.lastBottom <= result.dockTop && result.lastTop >= 0, `último elemento tapado: ${JSON.stringify(result)}`);
  });
  await run('lector tiene un único control de transporte', async () => {
    const result = await page.evaluate(async () => {
      const {readerMarkup}=await import('/reader.js');
      const song={id:'synthetic',title:'Canción de prueba',key:'C',slides:[]}; s.library={songs:[song],setlists:[]};
      const host=document.createElement('div'); host.innerHTML=readerMarkup(song,{id:song.id,semitones:0});
      return { down:host.querySelectorAll('[data-action="transpose-down"], [data-action="quick-transpose-down"]').length, up:host.querySelectorAll('[data-action="transpose-up"], [data-action="quick-transpose-up"]').length, reset:host.querySelectorAll('[data-action="reset-key"]').length };
    });
    assert.deepEqual(result,{down:1,up:1,reset:1});
  });
  await run('orden tardía no modifica la nueva sesión', async () => {
    const result=await page.evaluate(async () => { reset('live'); const p=m.sendRemoteCommand({type:'step_live',delta:1},()=>{}); s.lanSession={connected:true,role:'remote',hostLabel:'nueva'}; s.remote={loading:false,pending:false,error:'',snapshot:{version:8,blankMode:'none',service:[]}}; calls[0].resolve({version:2,blankMode:'none',service:[]}); await p; return s.remote.snapshot.version; });
    assert.equal(result,8);
  });
  await run('navegación móvil mantiene etiquetas completas', async () => {
    await page.setViewportSize({width:360,height:800});
    const result=await page.evaluate(async () => { const {shell}=await import('/shell.js'); s.reader=null; s.tab='library'; document.querySelector('#app').innerHTML=shell(''); return [...document.querySelectorAll('.bottom-nav button span')].map(e=>({label:e.textContent,height:e.getBoundingClientRect().height,line:parseFloat(getComputedStyle(e).lineHeight),width:e.getBoundingClientRect().width,scroll:e.scrollWidth})); });
    assert.equal(result.length,5);
    for (const label of result) assert(label.height <= label.line + 1 && label.scroll <= label.width + 1, JSON.stringify(label));
  });
  await run('visor limpio permite alcanzar contenido largo', async () => {
    await page.setViewportSize({width:360,height:640});
    const result=await page.evaluate(async () => { const {shell}=await import('/shell.js'); s.reader=null; s.tab='viewer'; s.viewer.clean=true; s.lanSession={connected:true,role:'stage'}; document.querySelector('#app').innerHTML=shell('<div class="viewer-clean-screen"><div style="height:1500px">Letra de prueba</div><button id="end">Final</button></div>'); const el=document.querySelector('#content'); el.scrollTop=el.scrollHeight; return {height:el.clientHeight,total:el.scrollHeight,scroll:el.scrollTop}; });
    assert(result.total > result.height && result.scroll > 0, JSON.stringify(result));
  });
  await run('herramientas de canciones caben en una fila', async () => {
    await page.setViewportSize({width:390,height:844});
    const result=await page.evaluate(async () => { const {shell}=await import('/shell.js'); const {libraryMarkup}=await import('/catalog.js'); s.reader=null; s.tab='library'; document.querySelector('#app').innerHTML=shell(libraryMarkup('Prueba')); return [...document.querySelectorAll('.catalog .filter-chips button, .catalog-actions button')].map(e=>({label:e.textContent.trim(),top:e.getBoundingClientRect().top})); });
    assert.equal(result.length,4); assert(result.every(x=>Math.abs(x.top-result[0].top)<2),JSON.stringify(result));
  });
  await run('contenido conservado se identifica como desactualizado', async () => {
    const result=await page.evaluate(async () => { const {remoteMarkup}=await import('/remote.js'); reset('live'); s.remote.connectionState='reconnecting'; const host=document.createElement('div'); host.innerHTML=remoteMarkup(); return host.textContent; });
    assert.match(result,/desactualizad/i);
  });
  await run('Conectar presenta primero el estado local', async () => {
    const result=await page.evaluate(async () => { const {connectionMarkup}=await import('/connection-view.js'); s.connectFilter='all'; const host=document.createElement('div'); host.innerHTML=connectionMarkup(); const status=host.querySelector('#connection-state'); const form=host.querySelector('#cloud-form'); return Boolean(status.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING); });
    assert.equal(result,true);
  });
  await run('visor limpio amplía la letra sin alterar salida', async () => {
    const result=await page.evaluate(() => { const host=document.createElement('div'); host.innerHTML='<div class="viewer-view"><div class="viewer-stage-current">Prueba</div></div><div class="viewer-clean-screen"><div class="viewer-clean-content"><div class="viewer-stage-current">Prueba</div></div></div>'; document.body.append(host); const values=[...host.querySelectorAll('.viewer-stage-current')].map(e=>parseFloat(getComputedStyle(e).fontSize)); host.remove(); return values; });
    assert(result[1] > result[0], JSON.stringify(result));
  });
  await run('respuesta anterior no reaparece tras cambiar y volver', async () => {
    const result=await page.evaluate(async () => { const {navigate}=await import('/navigation.js'); reset('live'); const p=m.refreshRemoteState({quiet:true},()=>{}); navigate('library',()=>{}); navigate('live',()=>{}); calls[0].resolve({version:9,blankMode:'none',service:[]}); await p; return s.remote.snapshot.version; });
    assert.equal(result,1);
  });
  await run('actualizar estado conserva borrador y panel abierto', async () => {
    const result=await page.evaluate(async () => { const {connectionMarkup}=await import('/connection-view.js'); s.connectFilter='all'; document.querySelector('#app').innerHTML=connectionMarkup(); document.querySelector('#cloud-url').value='borrador'; document.querySelector('.connection-details').open=true; m.updateConnectionUI(); return {draft:document.querySelector('#cloud-url').value,open:document.querySelector('.connection-details').open}; });
    assert.deepEqual(result,{draft:'borrador',open:true});
  });
  await run('controles y último elemento accesibles en horizontal', async () => {
    await page.setViewportSize({width:740,height:360});
    const result=await page.evaluate(async () => { const {remoteMarkup}=await import('/remote.js'); const {shell}=await import('/shell.js'); reset('live'); s.remote.snapshot={version:1,hostLabel:'test',serviceName:'Ensayo',blankMode:'none',live:{entryId:'e0',slideIndex:0},preview:null,service:Array.from({length:20},(_,i)=>({id:`e${i}`,title:`Elemento ${i}`,slides:[{body:'Prueba'}]}))}; document.querySelector('#app').innerHTML=shell(remoteMarkup()); const scroll=document.querySelector('#shell-scroll'); const lastNode=document.querySelector('[data-remote-entry="e19"]'); lastNode.scrollIntoView({block:'end'}); const dock=document.querySelector('.remote-controls-dock').getBoundingClientRect(); const nav=document.querySelector('.bottom-nav').getBoundingClientRect(); const last=document.querySelector('[data-remote-entry="e19"]').getBoundingClientRect(); return {dockTop:dock.top,dockBottom:dock.bottom,navRight:nav.right,dockLeft:dock.left,lastTop:last.top,lastBottom:last.bottom,scroll:scroll.scrollTop}; });
    assert(result.scroll > 0 && result.dockTop >= 0 && result.dockBottom <= 360 && result.dockLeft >= result.navRight && result.lastTop >= 0 && result.lastBottom <= result.dockTop, JSON.stringify(result));
  });
  await run('navegación accesible con texto ampliado y ventana estrecha', async () => {
    await page.setViewportSize({width:320,height:740});
    const result=await page.evaluate(async () => { const {shell}=await import('/shell.js'); s.reader=null; s.tab='library'; document.documentElement.style.fontSize='200%'; document.querySelector('#app').innerHTML=shell(''); const nav=document.querySelector('.bottom-nav'); const items=[...nav.querySelectorAll('button')]; const last=items.at(-1); last.scrollIntoView({block:'nearest',inline:'end'}); return {width:document.documentElement.scrollWidth, viewport:innerWidth, count:items.length, lastRight:last.getBoundingClientRect().right, navRight:nav.getBoundingClientRect().right, names:items.map(x=>x.textContent.trim())}; });
    assert.equal(result.count,5); assert(result.width <= result.viewport,JSON.stringify(result)); assert(result.lastRight <= result.navRight + 1,JSON.stringify(result));
    await page.evaluate(()=>document.documentElement.style.fontSize='');
  });
  await run('actualización diferida se aplica al terminar de editar', async () => {
    const result=await page.evaluate(async () => { reset('live'); document.querySelector('#app').innerHTML='<form id="remote-alert-form"><input id="typing"></form>'; document.querySelector('#typing').focus(); let renders=0; const render=()=>renders++; let p=m.refreshRemoteState({quiet:true},render); calls.at(-1).resolve({version:2,blankMode:'none',service:[]}); await p; document.querySelector('#typing').blur(); p=m.refreshRemoteState({quiet:true},render); calls.at(-1).resolve({version:2,blankMode:'none',service:[]}); await p; return renders; });
    assert.equal(result,1);
  });
  await run('nueva sesión consulta sin esperar petición anterior', async () => {
    const result=await page.evaluate(async () => { reset('live'); const a=m.refreshRemoteState({quiet:true},()=>{}); s.lanSession={connected:true,role:'remote',hostLabel:'nueva'}; s.remote={loading:false,pending:false,error:'',snapshot:{version:8,blankMode:'none',service:[]}}; const b=m.refreshRemoteState({quiet:true},()=>{}); const count=calls.length; calls.forEach(c=>c.resolve({version:9,blankMode:'none',service:[]})); await Promise.all([a,b]); return count; });
    assert.equal(result,2);
  });
  await run('reconexión no introduce avisos que desplazan contenido', async () => {
    const result=await page.evaluate(async () => { const {remoteMarkup}=await import('/remote.js'); reset('live'); s.remote.connectionState='reconnecting'; s.remote.failures=2; s.remote.error='No se pudo conectar'; const host=document.createElement('div'); host.innerHTML=remoteMarkup(); return {banner:host.querySelectorAll('.connection-error').length,text:host.querySelector('[data-lan-status]')?.textContent}; });
    assert.equal(result.banner,0); assert.match(result.text,/interrumpida/);
  });
  await run('fallo de orden no vuelve a enviarla automáticamente', async () => {
    const result=await page.evaluate(async () => { reset('live'); const p=m.sendRemoteCommand({type:'step_live',delta:1},()=>{}); calls[0].reject('fallo'); await p; const poll=m.refreshRemoteState({quiet:true},()=>{}); calls.at(-1).resolve({version:1,blankMode:'none',service:[]}); await poll; return calls.map(c=>c.name); });
    assert.deepEqual(result,['send_lan_control','get_lan_remote_state']);
  });
  if (failed) process.exitCode = 1;
  console.log(`Resumen: ${22-failed} PASS, ${failed} FAIL`);
} finally { await browser.close(); await new Promise(r=>server.close(r)); }
