import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temporary=await mkdtemp(resolve(tmpdir(),'proyecta-smoke-'));
const bridge=spawn(resolve(repo,'target/debug/examples/browser_bridge'),[resolve(temporary,'library.sqlite3')],{stdio:['pipe','pipe','inherit']});
const pending=[];
createInterface({input:bridge.stdout}).on('line',line=>{
  const request=pending.shift();const result=JSON.parse(line);
  if(result.error) console.error(`Rust command ${request.command}: ${result.error}`);
  if(result.error) request.reject(result.error); else request.resolve(result.result);
});
bridge.on('exit',code=>{for(const request of pending.splice(0))request.reject(`Rust bridge exited: ${code}`);});
function invoke(command,args={}) {return new Promise((resolve,reject)=>{pending.push({resolve,reject,command});bridge.stdin.write(JSON.stringify({command,args})+'\n');});}
const server=createServer(async(request,response)=>{
  const name=request.url==='/'?'index.html':request.url.slice(1);
  if(!['index.html','app.js','controller.js','state.js','commands.js','format.js','components.js','shell.js','feedback.js','navigation.js','screens.js','styles.css','tokens.css','components.css','screens.css','layout.css'].includes(name)){response.writeHead(404).end();return;}
  response.setHeader('content-type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');
  try { response.end(await readFile(resolve(repo,'web',name))); }
  catch { response.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',error=>errors.push(String(error)));
  await page.exposeFunction('rustInvoke',invoke);
  await page.addInitScript(()=>{window.__TAURI__={core:{invoke:async(command,args)=>{
    window.commandCounts ||= {};
    window.commandCounts[command] = (window.commandCounts[command] || 0) + 1;
    const result = await window.rustInvoke(command,args);
    if (command === 'mobile_rehearsal_view' && window.delayNextReader) {
      window.delayNextReader = false;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    return result;
  }}};});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);

  for (const path of ['/../Cargo.toml', '/state.js?not-allowed', '/tokens.css/extra', '/src-tauri/src/lib.rs']) {
    const response = await page.request.get(`http://127.0.0.1:${server.address().port}${path}`);
    assert.equal(response.status(), 404);
  }
  await page.getByRole('button',{name:'Activar tema oscuro'}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.reload();
  await page.getByRole('button',{name:'Activar tema claro'}).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.getByRole('button',{name:'Activar tema claro'}).click();
  await page.setViewportSize({width:1200,height:917});
  assert.equal(await page.locator('nav[aria-label="Principal"]').evaluate(nav=>getComputedStyle(nav).flexDirection),'column');
  await page.getByRole('button',{name:'Repertorios',exact:true}).click();
  assert.equal(await page.locator('[aria-current="page"]').textContent(),'Repertorios');
  await page.getByRole('button',{name:'Canciones',exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('nav[aria-label="Principal"]').evaluate(nav=>getComputedStyle(nav).flexDirection),'row');
  await page.getByRole('button',{name:'Probar con una canción de ejemplo'}).click();
  await page.getByRole('button',{name:/Una luz en el camino/}).click();
  await page.locator('.transpose strong').waitFor();
  assert.equal(await page.locator('.transpose strong').textContent(),'C');
  await page.getByRole('button',{name:'Activar tema oscuro'}).click();
  await page.getByRole('button',{name:'Activar tema claro'}).waitFor();
  await page.locator('.transpose strong').waitFor();
  assert.equal(await page.locator('.transpose strong').textContent(), 'C');
  await page.getByRole('button',{name:'Activar tema claro'}).click();
  await page.getByRole('button',{name:'Volver',exact:true}).click();
  await page.getByRole('heading',{name:'Tus canciones',exact:true}).waitFor();
  await page.goForward();
  await page.locator('.transpose strong').waitFor();

  await page.getByRole('button',{name:'Subir un semitono'}).click();
  await page.waitForFunction(()=>document.querySelector('.transpose strong')?.textContent==='C#');
  assert.equal((await invoke('get_mobile_library')).songs[0].key,'C');
  await page.getByRole('button',{name:'Volver',exact:true}).click();

  await page.evaluate(()=>{window.delayNextReader=true;});
  await page.getByRole('button',{name:/Una luz en el camino/}).click();
  await page.getByRole('button',{name:'Conectar',exact:true}).click();
  await page.waitForTimeout(300); // Exceed the injected stale-response delay.
  assert.equal(await page.locator('.reader').count(),0);
  await page.getByRole('heading',{name:'Conecta tu cancionero',exact:true}).waitFor();
  await page.getByRole('button',{name:'Canciones',exact:true}).click();
  await page.getByRole('button',{name:'Nueva canción',exact:true}).click();
  await page.getByLabel('Título',{exact:true}).fill('Ánimo <img src=x onerror=alert(1)>');
  await page.getByLabel('Tono',{exact:true}).fill('D');
  await page.getByLabel('Letra con acordes',{exact:true}).fill('[D]Palabras [G]para ensayar');
  await page.locator('#song-form').evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await page.getByRole('button',{name:/Ánimo/}).waitFor();
  assert.equal(await page.evaluate(()=>window.commandCounts.save_mobile_song),1,'Duplicate submit wrote twice');
  await page.getByRole('button',{name:/Ánimo/}).waitFor();
  assert.equal(await page.locator('.song-list img').count(),0);
  await page.getByRole('searchbox').fill('animo');
  assert.equal(await page.locator('.song-card').count(),1);
  await page.getByRole('searchbox').fill('');
  await page.getByRole('button',{name:'Repertorios',exact:true}).click();
  await page.getByRole('button',{name:'Crear repertorio',exact:true}).click();
  await page.getByLabel('Nombre',{exact:true}).fill('Viernes');
  const songs=(await invoke('get_mobile_library')).songs;
  await page.getByLabel('Añadir canción').selectOption(songs[0].id);
  await page.getByLabel('Añadir canción').selectOption(songs[1].id);
  await page.getByLabel('Añadir canción').selectOption(songs[0].id);
  assert.equal(await page.locator('.setlist-entry').count(),3);
  await page.getByRole('button',{name:'Guardar repertorio',exact:true}).click();
  await page.getByRole('button',{name:/Viernes/}).click();
  await page.locator('[data-read-entry]').first().click();
  await page.locator('.transpose strong').waitFor();
  await page.getByRole('button',{name:'Subir un semitono'}).click();
  await page.waitForFunction(()=>document.querySelector('.transpose strong')?.textContent==='C#');
  await page.getByRole('button',{name:'Guardar tono en este repertorio'}).click();
  let stored=await invoke('get_mobile_library');
  assert.equal(stored.setlists[0].entries[0].semitones,1);
  assert.equal(stored.setlists[0].entries[2].semitones,0);
  assert.equal(stored.songs[0].key,'C');
  await page.getByRole('button',{name:'Siguiente ›'}).click();
  await page.waitForFunction(()=>document.querySelector('.transpose strong')?.textContent==='D');
  await page.reload();
  await page.getByRole('button',{name:/Una luz en el camino/}).waitFor();
  await page.getByRole('button',{name:/Ánimo/}).click();
  await page.locator('.reader-title').waitFor();
  await page.getByRole('button',{name:'Editar canción'}).click();
  await page.getByLabel('Título',{exact:true}).fill('Ánimo editado');
  await page.getByRole('button',{name:'Guardar canción',exact:true}).click();
  await page.getByRole('heading',{name:'Ánimo editado',exact:true}).waitFor();
  await page.getByRole('button',{name:'Eliminar canción',exact:true}).click();
  await page.locator('#modal').getByRole('button',{name:'Eliminar',exact:true}).click();
  await page.getByRole('heading',{name:'Tus canciones',exact:true}).waitFor();
  stored=await invoke('get_mobile_library');
  assert.equal(stored.songs.length,1);
  assert.equal(stored.setlists[0].entries.length,2);
  await page.getByRole('button',{name:'Conectar',exact:true}).click();
  await page.getByRole('heading',{name:'Cancionero compartido · Turso'}).waitFor();
  assert.equal(await page.locator('#cloud-url').inputValue(),'libsql://proyecta-dev-naravena.aws-eu-west-1.turso.io');
  assert.equal(await page.locator('#cloud-token').getAttribute('type'),'password');
  await page.locator('#cloud-url').fill('https://example.com');
  await page.locator('#cloud-token').fill('example-token-not-a-real-secret');
  await page.getByRole('button',{name:'Guardar conexión y descargar'}).click();
  await page.locator('#form-error').filter({hasText:'turso.io'}).waitFor();
  assert.equal((await invoke('get_mobile_library')).songs.length,1);
  assert.equal((await invoke('get_cloud_status')).configured,false);
  // Imported legacy charts use // chord rows, unlike the ChordPro demo.
  const legacy=await readFile(resolve(repo,'tests/fixtures/songbook-comments.json'),'utf8');
  await invoke('import_mobile_songs',{filename:'comentarios.json',content:legacy});
  await page.reload();
  await page.getByRole('button',{name:/AL MIRARTE A TÍ/}).click();
  await page.waitForFunction(()=>document.querySelector('.transpose strong')?.textContent==='B');
  const originalChart=await page.locator('.song-content .chart').textContent();
  await page.getByRole('button',{name:'Subir un semitono'}).click();
  await page.waitForFunction(()=>document.querySelector('.transpose strong')?.textContent==='C');
  const raisedChart=await page.locator('.song-content .chart').textContent();
  assert.notEqual(raisedChart,originalChart);
  assert.match(raisedChart,/F\s+Am\s+G/);
  assert.match(raisedChart,/Quiero verte, conocer Tu voluntad/);
  await page.getByRole('button',{name:'Bajar un semitono'}).click();
  await page.waitForFunction(()=>document.querySelector('.transpose strong')?.textContent==='B');
  assert.equal(await page.locator('.song-content .chart').textContent(),originalChart);
  await page.getByRole('button',{name:'Bajar un semitono'}).click();
  await page.waitForFunction(()=>document.querySelector('.transpose strong')?.textContent==='A#');
  assert.match(await page.locator('.song-content .chart').textContent(),/D#\s+Gm\s+F/);
  assert.equal((await invoke('get_mobile_library')).songs.find(song=>song.title==='AL MIRARTE A TÍ').key,'B');
  await page.getByRole('button',{name:'Volver',exact:true}).click();
  for(const viewport of [{width:360,height:740},{width:800,height:1000}]){
    await page.setViewportSize(viewport);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Unexpected horizontal overflow');
  }
  await page.setViewportSize({width:390,height:844});
  if(process.env.SCREENSHOT_PATH) await page.screenshot({path:process.env.SCREENSHOT_PATH,fullPage:true});

  // Shared chrome: both themes, tablet/phone, horizontal and large system text.
  for (const viewport of [{width:360,height:740},{width:740,height:360},{width:1200,height:917}]) {
    await page.setViewportSize(viewport);
    for (const dark of [false, true]) {
      if ((await page.locator('html').getAttribute('data-theme') === 'dark') !== dark) {
        await page.getByRole('button',{name:dark?'Activar tema oscuro':'Activar tema claro'}).click();
      }
      await page.evaluate(()=>document.documentElement.style.fontSize='200%');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Shared layout overflow with large text');
      assert(await page.locator('nav[aria-label="Principal"] button').evaluateAll(buttons=>buttons.every(button=>{
        const box=button.getBoundingClientRect();return box.width>=48 && box.height>=48;
      })), 'Navigation touch targets smaller than 48px');
      await page.evaluate(()=>document.documentElement.style.fontSize='');
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Activar tema claro'}).click();
  if (process.env.REVIEW_SCREENSHOTS) await page.screenshot({path:resolve(process.env.REVIEW_SCREENSHOTS,'phone-light.png'),fullPage:true});
  await page.getByRole('button',{name:/AL MIRARTE A TÍ/}).click();
  await page.locator('.transpose strong').waitFor();
  await page.setViewportSize({width:1200,height:917});
  await page.getByRole('button',{name:'Activar tema oscuro'}).click();
  await page.locator('.transpose strong').waitFor();
  if (process.env.REVIEW_SCREENSHOTS) await page.screenshot({path:resolve(process.env.REVIEW_SCREENSHOTS,'tablet-dark-reader.png'),fullPage:true});
  await page.getByRole('button',{name:'Editar canción'}).click();
  assert.equal(await page.locator('dialog').getAttribute('aria-labelledby'),'dialog-title');
  await page.setViewportSize({width:390,height:400}); // Reduced visual viewport, not a real Android keyboard.
  assert(await page.locator('dialog').evaluate(dialog=>{
    const box=dialog.getBoundingClientRect();return box.top>=0 && box.bottom<=innerHeight;
  }), 'Dialog does not fit reduced viewport');
  await page.getByLabel('Notas para ensayar').fill('Borrador no guardado');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.notEqual((await invoke('get_mobile_library')).songs.find(song=>song.title==='AL MIRARTE A TÍ').notes,'Borrador no guardado');
  assert.deepEqual(errors,[]);
  console.log('PASS: UI + real Rust/SQLite: CRUD, XSS, accent search, transpose, repeated songs, independent setlist keys, reload, delete cleanup, phone/tablet widths, module allowlist, navigation/forward, theme persistence, stale reader response.');
} finally {
  await browser.close();
  const bridgeClosed = once(bridge, 'close');
  bridge.stdin.end();
  await bridgeClosed; // Release SQLite handles before unlinking on Windows.
  await new Promise(resolve => server.close(resolve));
  await rm(temporary,{recursive:true,force:true});
}
