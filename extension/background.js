const SITES=new Set(['http://127.0.0.1:43128',"https://agustinbarral14.github.io"]),LENOX='https://empleados.lenoxhr.com',LENOX_HOME=LENOX+'/panel';const locks=new Set();
function allowedPage(url){try{const u=new URL(url);return SITES.has(u.origin)&&(u.origin==='http://127.0.0.1:43128'||u.pathname.startsWith('/demas/'))}catch{return false}}
const validMonth=s=>typeof s==='string'&&/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(s);
function lenoxPath(address,path){
 if(!address)return false;
 const url=new URL(address);
 return url.origin===LENOX&&url.pathname.replace(/\/$/,'')===path;
}
async function linkedTab(sourceTab){
 const key=`lenox-${sourceTab.id}`;
 const id=(await chrome.storage.session.get(key))[key];
 let tab;
 if(id){
  try{
   const saved=await chrome.tabs.get(id);
   if(saved.windowId===sourceTab.windowId&&saved.url&&new URL(saved.url).origin===LENOX)tab=saved;
  }catch{}
 }
 if(tab){
  const changes=lenoxPath(tab.url,'/panel')?{active:true}:{active:true,url:LENOX_HOME};
  return chrome.tabs.update(tab.id,changes);
 }
 tab=await chrome.tabs.create({windowId:sourceTab.windowId,url:LENOX_HOME,active:true});
 await chrome.storage.session.set({[key]:tab.id});
 return tab;
}
async function openMarcaciones(tabId){
 const home=await loaded(tabId);
 if(!home.url||new URL(home.url).origin!==LENOX)throw Error('Iniciá sesión en Lenox y volvé a pulsar Leer fichajes.');
 let menu;
 try{
  [menu]=await chrome.scripting.executeScript({target:{tabId},files:['lenox-menu.js']});
 }catch(error){
  // La navegación puede terminar el documento justo después de pulsar el enlace.
  const tab=await chrome.tabs.get(tabId);
  if(!lenoxPath(tab.pendingUrl||tab.url,'/marcaciones'))throw error;
 }
 if(menu?.result?.error)throw Error(menu.result.error);
 const deadline=Date.now()+18000;
 while(Date.now()<deadline){
  const tab=await chrome.tabs.get(tabId);
  if(!tab.pendingUrl&&tab.status==='complete'&&lenoxPath(tab.url,'/marcaciones'))return;
  await new Promise(resolve=>setTimeout(resolve,150));
 }
 throw Error('Lenox mostró Marcaciones en el menú, pero no abrió esa pantalla.');
}
async function loaded(tabId,site='Lenox'){const deadline=Date.now()+25000;while(Date.now()<deadline){const tab=await chrome.tabs.get(tabId);if(tab.status==='complete'&&!tab.pendingUrl)return tab;await new Promise(r=>setTimeout(r,250))}throw Error(site+' tardó en abrir. Esperá a que cargue y volvé a sincronizar.')}
async function reloadComplete(tabId,site='Lenox'){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{chrome.tabs.onUpdated.removeListener(listener);reject(Error(site+' tardó en recargar. Volvé a sincronizar.'))},25000);const listener=(id,info)=>{if(id===tabId&&info.status==='complete'){clearTimeout(timer);chrome.tabs.onUpdated.removeListener(listener);resolve()}};chrome.tabs.onUpdated.addListener(listener);chrome.tabs.reload(tabId).catch(e=>{clearTimeout(timer);chrome.tabs.onUpdated.removeListener(listener);reject(e)})})}
const REMOTE_PORTAL = 'https://gl-personal-produccion.graficalimite.workers.dev/mi/fichaje-remoto';
function remotePortalPage(address) {
 if (!address) return false;
 const url=new URL(address);
 return url.origin+url.pathname===REMOTE_PORTAL;
}
let readingRemote=false;
async function readRemotePortal(sourceTab) {
 if (readingRemote) throw Error('Ya hay una lectura de fichajes remotos en curso.');
 readingRemote=true;
 try {
  const tabs=await chrome.tabs.query({windowId:sourceTab.windowId,url:REMOTE_PORTAL+'*'});
  const existing=tabs.find(candidate=>remotePortalPage(candidate.url));
  const tab=existing
   ? await chrome.tabs.update(existing.id,{active:true})
   : await chrome.tabs.create({windowId:sourceTab.windowId,url:REMOTE_PORTAL,active:true});
  const site='El Portal de Personal';
  let ready=await loaded(tab.id,site);
  if (existing && remotePortalPage(ready.url)) {
   await reloadComplete(tab.id,site);
   ready=await loaded(tab.id,site);
  }
  if (!remotePortalPage(ready.url)) {
   throw Error('Iniciá sesión en el Portal de Personal y volvé a pulsar Importar fichajes.');
  }
  const [injected]=await chrome.scripting.executeScript({target:{tabId:tab.id},files:['remote-reader.js']});
  if (injected?.result?.error) throw Error(injected.result.error);
  if (!Array.isArray(injected?.result?.items)) throw Error('No se pudo leer el historial remoto del portal.');
  try {
   if ((await chrome.tabs.get(tab.id)).active) await chrome.tabs.update(sourceTab.id,{active:true});
  } catch {}
  return injected.result;
 } finally {
  readingRemote=false;
 }
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{if(!sender.tab||sender.frameId!==0||!sender.url||!allowedPage(sender.url)){reply({error:'Origen no autorizado.'});return false}
 (async()=>{const id=sender.tab.id;if(m.action==='HELLO')return{version:chrome.runtime.getManifest().version};if(m.action==='READ_REMOTE')return readRemotePortal(sender.tab);if(m.action==='OPEN'){await linkedTab(sender.tab);return{opened:true}}if(!['SYNC','HISTORY'].includes(m.action))throw Error('Acción no permitida.');if(m.action==='HISTORY'){m.from='2025-01';const now=new Date();m.to=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')}if(!validMonth(m.from)||!validMonth(m.to)||m.from>m.to)throw Error('El rango de meses es inválido.');if(locks.has(id))throw Error('Ya hay una lectura en curso.');locks.add(id);try{
 const tab=await linkedTab(sender.tab);
 await openMarcaciones(tab.id);
 const injected=await chrome.scripting.executeScript({target:{tabId:tab.id},files:['lenox-reader.js']});
 const result=injected?.[0]?.result;if(!result?.ready)throw Error('No se pudo preparar la lectura en Lenox.');
 const output=await chrome.tabs.sendMessage(tab.id,{source:'demas-background',action:'READ',from:m.from,to:m.to});if(output.error)throw Error(output.error);
 try{if((await chrome.tabs.get(tab.id)).active)await chrome.tabs.update(id,{active:true})}catch{}try{await chrome.storage.local.set({demasLastSync:{at:Date.now(),markCount:output.result.markCount}})}catch{}return output.result;
 }finally{locks.delete(id)}})().then(result=>reply({result})).catch(error=>reply({error:error.message||'No se pudo leer Lenox.'}));return true;
});
