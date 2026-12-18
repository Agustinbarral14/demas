import {makeSalaryPdf} from './salary-pdf.mjs?v=0.6.8';
import {REMOTE_MULTIPLIER,portalRemoteMarks,manualRemoteMarks,summarizeRemote,remoteExtraGroup} from './remote.mjs?v=0.6.12';
import {hasHolidayCalendar} from './holidays.mjs?v=0.6.5';
import {mergeCorrections,monthCalculation,paymentBalance,validPayAdjustment,applyPayAdjustments} from './adjustments.mjs?v=0.6.11';
import {salaryEstimate,DEFAULT_SATURDAY_MULTIPLIER,NATIONAL_HOLIDAY_MULTIPLIER,validSaturdayMultiplier,WAGE_SOURCE,WAGE_IMAGE,SCALES} from './salary.mjs?v=0.6.12';
import {readWagePhoto} from './wage-photo.mjs?v=0.6.0';
import {registeredMonths,neighboringMonth,monthDays} from './calendar.mjs?v=0.6.5';
import {makeXlsx} from './export.mjs?v=0.6.12';
import {APP_VERSION,MIN_CONNECTOR,compareVersions,reviewReason} from './release.mjs?v=0.6.14';
let salaryPdfReport=null;
const RESUME_KEY='demas-update-resume';let connectorVersion=null,releaseInfo=null;
import {monthNames,validMonth,minutes,localDate,parseMarks,calculate,automaticSyncDue} from './core.mjs?v=0.6.5';
const $=id=>document.getElementById(id);let data=[],active='all',start=540,end=1080,rows=[],totals={},saturday={},holiday={},source='empty',loadedAt=null,bridge=false,busy=false,connected=false,requestNumber=0;const requests=new Map();
let accountName='',corrections={},extraOverrides={},payments={},editing=null;
let remotePortalMarks=[], manualRemoteDays=new Map(), remoteDays=new Map(), remoteMinutes=0, remoteSaturdayMinutes=0, remoteHolidayMinutes=0;
const paySettingsKey=(name=accountName)=>'demas-pay-adjustments-v1:'+encodeURIComponent(name);
function paySettings(name=accountName){
 try{
  const stored=JSON.parse(localStorage.getItem(paySettingsKey(name))||'{}')||{};
  return Object.fromEntries(Object.entries(stored).filter(([month,entries])=>validMonth(month)&&Array.isArray(entries))
   .map(([month,entries])=>[month,entries.filter(validPayAdjustment)]).filter(([,entries])=>entries.length));
 }catch{return {}}
}
function migratePaySettings(name){
 const pending=paySettings('');
 if(!Object.keys(pending).length)return;
 const current=paySettings(name);
 for(const [month,entries] of Object.entries(pending)){
  current[month]=[...new Map([...(current[month]||[]),...entries].map(entry=>[entry.id,entry])).values()];
 }
 try{
  localStorage.setItem(paySettingsKey(name),JSON.stringify(current));
  localStorage.removeItem(paySettingsKey(''));
 }catch{}
}
function calendarRecords(){
 return [...mergeCorrections(data,corrections),...remoteDays.values(),...Object.keys(paySettings()).map(month=>({date:month+'-01'}))];
}
function updateRemoteCalendar(){
 const imported=remotePortalMarks.filter(mark=>!manualRemoteDays.has(mark.date));
 remoteDays=summarizeRemote([...imported,...[...manualRemoteDays.values()].flat()]);
 renderMonths();
 compute();
}
function personalKey(){return 'demas-personal-v1:'+encodeURIComponent(accountName||'unidentified')}
function cleanSavedCorrections(){
 try{for(const key of Object.keys(localStorage).filter(key=>key.startsWith('demas-personal-v1:'))){try{const saved=JSON.parse(localStorage.getItem(key)||'{}');localStorage.setItem(key,JSON.stringify({payments:saved.payments||{}}))}catch{localStorage.removeItem(key)}}}catch{}
 try{const saved=JSON.parse(sessionStorage.getItem('demas-unidentified-personal')||'null');if(saved)sessionStorage.setItem('demas-unidentified-personal',JSON.stringify({payments:saved.payments||{}}))}catch{sessionStorage.removeItem('demas-unidentified-personal')}
}
function loadPersonal(name=''){accountName=name;corrections={};extraOverrides={};payments={};if(!name)return;try{const saved=JSON.parse(localStorage.getItem(personalKey())||'{}');if(saved.payments&&typeof saved.payments==='object')payments=Object.fromEntries(Object.entries(saved.payments).filter(([m,n])=>validMonth(m)&&Number.isFinite(n)&&n>=0&&n<=1000000000));}catch{status('No se pudo recuperar el importe cobrado.')}}
function savePersonal(){if(!accountName){sessionStorage.setItem('demas-unidentified-personal',JSON.stringify({payments}));return}localStorage.setItem(personalKey(),JSON.stringify({payments}));}
cleanSavedCorrections();
let wageScales=SCALES,photoScales=[],wageCandidate=null,lastWageCheck=0;
const monthLabel=v=>{const[y,m]=v.split('-');return `${monthNames[+m]} ${+y}`};const dateLabel=d=>d.split('-').reverse().join('/');
const duration=(n,sign='')=>`${n>0?sign:''}${Math.floor(Math.abs(n)/60)}<span class="unit"> h </span>${String(Math.abs(n)%60).padStart(2,'0')}<span class="unit"> min</span>`;const plain=n=>`${Math.floor(Math.abs(n)/60)} h ${String(Math.abs(n)%60).padStart(2,'0')} min`;const count=n=>`${n} ${n===1?'vez':'veces'}`;
function status(text){$('data-status').textContent=text}
function setMonth(value){$('from').value=value;$('to').value=value;const select=$('month-select');if(![...select.options].some(o=>o.value===value)){const option=new Option(monthLabel(value),value);select.add(option,0)}select.value=value;}
function renderMonths(){
 const selected=$('from').value,current=localDate().slice(0,7),months=registeredMonths(calendarRecords()).reverse();
 $('month-select').replaceChildren(...months.map(m=>new Option(monthLabel(m),m)));$('month-select').value=months.includes(selected)?selected:'';
 $('month-button').textContent=monthLabel(selected);$('month-menu').replaceChildren();$('month-button').disabled=!months.length;
 $('previous-month').disabled=!neighboringMonth(selected,-1,calendarRecords());$('next-month').disabled=!neighboringMonth(selected,1,calendarRecords());
 $('current-month').setAttribute('aria-pressed',String(selected===current));
 let year='';for(const m of months){if(year!==m.slice(0,4)){year=m.slice(0,4);const label=document.createElement('div');label.className='month-year';label.textContent=year;$('month-menu').append(label)}const button=document.createElement('button');button.type='button';button.textContent=monthNames[+m.slice(5)]+(m===current?' · Actual':'');button.setAttribute('aria-pressed',String(m===$('month-select').value));button.addEventListener('click',()=>{setMonth(m);setFilter('all');compute();renderMonths();closeMonths()});$('month-menu').append(button)}
}
function closeMonths(){$('month-menu').hidden=true;$('month-button').setAttribute('aria-expanded','false')}
$('month-button').addEventListener('click',()=>{const open=$('month-menu').hidden;$('month-menu').hidden=!open;$('month-button').setAttribute('aria-expanded',String(open))});
document.addEventListener('click',e=>{if(!e.target.closest('.month-picker'))closeMonths()});document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMonths()});
$('month-select').addEventListener('change',()=>{setMonth($('month-select').value);setFilter('all');compute();renderMonths()});
function currentMonth(){const value=localDate().slice(0,7);setMonth(value);active='all';renderMonths();compute();setFilter('all')}
function setFilter(value,scroll=false){active=value;document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===active)));renderTable();if(scroll)$('details').open=true;if(scroll)$('details').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'})}
function compute(){if(!validMonth($('from').value)||!validMonth($('to').value))return;({rows,totals,saturday,holiday}=monthCalculation(data,corrections,$('from').value,start,end,extraOverrides[$('from').value]??null));render()}
function nonworkingExtras(){
 return rows.reduce((minutes,row)=>minutes+(row.dayType==='nonworking'?row.before+row.after:0),0);
}
const balanceTime=minutes=>minutes%60?plain(minutes):minutes/60+' h';
const netHours=()=>totals.net+saturday.minutes+remoteSaturdayMinutes+remoteMinutes;
const hourSources=(lenox,remote)=>`Presenciales ${plain(lenox)} · Remoto ${plain(remote)}`;
function render(){const from=$('from').value,to=$('to').value,has=rows.length>0||extraOverrides[from]!==undefined||[...remoteDays.keys()].some(date=>date.startsWith(from)),lateN=rows.filter(r=>r.late>0).length,earlyN=rows.filter(r=>r.early>0).length;
 const remoteMonth=[...remoteDays.values()].filter(day=>day.date.startsWith(from));
 const remoteByGroup={ordinary:0,saturday:0,holiday:0};
 for(const day of remoteMonth)remoteByGroup[remoteExtraGroup(day.date)]+=day.minutes;
 remoteMinutes=remoteByGroup.ordinary;
 remoteSaturdayMinutes=remoteByGroup.saturday;
 remoteHolidayMinutes=remoteByGroup.holiday;
 const holidayDays=monthDays(from,rows).filter(row=>row.dayType==='holiday'&&(row.hasMarks||remoteDays.has(row.date)));
 $('holiday-card').hidden=!holidayDays.length;
 $('holiday-value').innerHTML=has?duration(holiday.minutes+remoteHolidayMinutes):'—';
 $('holiday-presential').textContent=holiday.minutes||remoteHolidayMinutes?'Presenciales '+balanceTime(holiday.minutes):'';
 $('holiday-remote').hidden=!remoteHolidayMinutes;
 $('holiday-remote').textContent=remoteHolidayMinutes?'Remoto '+balanceTime(remoteHolidayMinutes):'';
 $('holiday-rows').innerHTML=holidayDays.map(row=>{
  const local=row.holidayMinutes||0,remote=remoteDays.get(row.date);
  const pending=row.pending||remote?.pending;
  return `<tr><td>${dateLabel(row.date)}</td><td>${row.first||'—'}</td><td>${row.last||(row.hasMarks?'Pendiente':'—')}</td><td>${plain(local+(remote?.minutes||0))}${pending?' · Provisional':''}<small class="hours-origin">${hourSources(local,remote?.minutes||0)}</small></td></tr>`;
 }).join('');
 $('extra-presential').textContent=has?'Presenciales '+balanceTime(totals.extra):'';
 $('extra-remote').hidden=!remoteMinutes;
 $('extra-remote').textContent=remoteMinutes?'Remoto '+balanceTime(remoteMinutes):'';
 $('extra-saturday').textContent=has?'Sábados '+balanceTime(saturday.minutes+remoteSaturdayMinutes):'';
 const discounts=totals.late+totals.early;
 $('extra-discounts').hidden=!discounts;
 $('extra-discounts').textContent=discounts?'Descuentos −'+plain(discounts):'';
 $('ordinary-origin').textContent=has?hourSources(totals.extra,remoteMinutes):'';
 const pendingRemote=remoteMonth.filter(day=>day.pending).length;
 $('remote-month-note').hidden=!pendingRemote;
 $('remote-month-note').textContent=pendingRemote?`Remotos pendientes · ${pendingRemote}`:'';
 $('holiday-coverage').hidden = hasHolidayCalendar(from);
 $('period-title').textContent=from===to?monthLabel(from):`${monthLabel(from)} a ${monthLabel(to)}`;
 $('coverage').textContent=has?`${rows.length} ${rows.length===1?'día registrado':'días registrados'}${rows.some(r=>r.ongoing)?' · Hoy, en curso':''}`:source==='lenox'?'Lenox no muestra marcaciones en el período consultado.':'No hay marcaciones cargadas para este período.';
 for(const[id,n,sign]of[['late-value',totals.late,'−'],['early-value',totals.early,'−']])$(id).innerHTML=has?duration(n,sign):'—';
 const combinedNet=netHours();
 $('net-value').innerHTML=has?`${combinedNet>0?'+':combinedNet<0?'−':''}${duration(Math.abs(combinedNet))}`:'—';$('net-value').style.color=combinedNet<0?'var(--balance-negative)':'var(--balance-positive)';
 const nonworking = rows.filter(r=>r.dayType==='nonworking');
 const nonworkingBefore = nonworking.reduce((total,r)=>total+r.before,0);
 const nonworkingAfter = nonworking.reduce((total,r)=>total+r.after,0);
 $('nonworking-extra').hidden = !(nonworkingBefore+nonworkingAfter);
 $('nonworking-extra').innerHTML = `Extras de días no laborables<b>${plain(nonworkingBefore+nonworkingAfter)}</b>`;
 $('before-label').innerHTML=`Antes de las ${$('start').value}<b>${has?plain(totals.before-nonworkingBefore):'—'}</b>`;$('after-label').innerHTML=`Después de las ${$('end').value}<b>${has?plain(totals.after-nonworkingAfter):'—'}</b>`;
 $('late-caption').textContent=`Después de las ${$('start').value}`;$('early-caption').textContent=`Antes de las ${$('end').value}`;$('schedule-label').textContent=`${$('start').value} a ${$('end').value}`;
 $('late-count').textContent=has?count(lateN):'—';$('early-count').textContent=has?count(earlyN):'—';$('all-count').textContent=monthDays(from,rows).length;$('tab-late-count').textContent=lateN;$('tab-early-count').textContent=earlyN;
 const chartRows=monthDays(from,rows),offset=(new Date(from+'-01T12:00:00Z').getUTCDay()+6)%7;
 const compact=n=>Math.abs(n)>=60?Math.floor(Math.abs(n)/60)+' h'+(Math.abs(n)%60?' '+Math.abs(n)%60:''):Math.abs(n)+' min';
 $('chart').innerHTML='<span class="calendar-spacer" style="grid-column:span '+offset+'" '+(!offset?'hidden':'')+'></span>'+chartRows.map(r=>{
  const value=r.dayType==='holiday'?r.holidayMinutes||0:r.saturday?r.saturdayMinutes:r.before+r.after-r.late-r.early;
  const tone=r.dayType==='holiday'?'holiday':r.saturday?'saturday':value<0?'minus':value>0?'plus':'neutral';
  const remote=remoteDays.get(r.date);
  const remoteLabel=remote?plain(remote.minutes)+(remote.pending?' · Pendiente':''):'';
  const text=dateLabel(r.date)+(r.dayType==='holiday'?' · Feriado nacional':r.dayType==='nonworking'?' · Día no laborable':'')+(r.hasMarks?' · '+r.first+' a '+(r.last||'pendiente')+' · '+(r.dayType==='holiday'?'Horas de feriado: ':r.saturday?'Extras de sábado: ':'Saldo: ')+(value<0?'−':value>0?'+':'')+compact(value)+(r.pending?' · Provisional':''):'')+(remote?' · Fichaje remoto: '+remoteLabel:r.hasMarks?'':' · Sin fichajes');
  return '<button type="button" class="day '+tone+(r.hasMarks||remote?'':' no-marks')+(r.date===localDate()?' today':'')+'" data-calendar-day="'+r.date+'" aria-label="'+text+'" data-tooltip="'+text+'"><span class="day-number">'+Number(r.date.slice(8))+'</span><strong>'+(r.hasMarks?(r.pending?(r.ongoing?'En curso':'Pendiente'):(value<0?'−':value>0&&!r.saturday&&r.dayType!=='holiday'?'+':'')+compact(value)):(remote?'':'—'))+'</strong>'+(remote?'<small class="remote-day">Remoto '+balanceTime(remote.minutes)+(remote.pending?' · Pendiente':'')+'</small>':'')+'</button>';
 }).join('');
 $('extra-adjusted').hidden=extraOverrides[from]===undefined;$('edit-extra').disabled=false;
 $('chart-foot').classList.toggle('hidden',!has);$('clear-data').classList.toggle('hidden',!data.length&&!remoteDays.size);renderTable();renderEnhancements();renderSalary();
}
function renderTable(){const visible=active==='all'?monthDays($('from').value,rows):rows.filter(r=>r[active]>0);const columns=active==='all'?['Fecha','Primer fichaje','Último fichaje','Extras','Tarde','Salida anticipada']:active==='late'?['Fecha','Hora de llegada','Horario esperado','Tiempo tarde']:['Fecha','Último fichaje','Horario esperado','Tiempo anticipado'];$('thead').innerHTML=`<tr>${columns.map(c=>`<th scope="col">${c}</th>`).join('')}</tr>`;
 $('tbody').innerHTML=visible.map(r=>{const future=r.date>localDate();const edit=future?'':`<button class="edit-fichajes" data-edit-day="${r.date}" aria-label="Editar primer y último fichaje del ${dateLabel(r.date)}" title="Editar primer y último fichaje">Editar fichajes</button>`;const first=`<span class="mark-cell">${r.first||'—'}${active==='all'?'':edit}</span>`,last=r.hasMarks===false?'—':r.last||'Pendiente';const remote=remoteDays.get(r.date);const date=dateLabel(r.date)+(remote?'<small class="manual-mark"> · Fichaje remoto '+plain(remote.minutes)+'</small>':'')+(r.dayType==='holiday'?' · Feriado':r.dayType==='nonworking'?' · No laborable':'')+(r.saturday?' · Sábado':'')+(r.manual?'<small class="manual-mark"> · Corregido</small>':'')+(r.hasMarks===false?'':reviewMarkup(r));const cells=active==='all'?[date,first,last,r.dayType==='holiday'?'<span class="caption">Feriado · por separado</span>':r.saturday?`<span class="green">+${plain(r.saturdayMinutes)}</span>`:`<span class="green">+${plain(r.before+r.after)}</span>`,r.late?`<span class="event late">−${plain(r.late)}</span>`:'—',r.pending?'<span class="caption">En revisión</span>':r.early?`<span class="event">−${plain(r.early)}</span>`:'—']:active==='late'?[date,first,$('start').value,`<span class="event late">−${plain(r.late)}</span>`]:[date,`<span class="mark-cell">${last}${edit}</span>`,$('end').value,`<span class="event">−${plain(r.early)}</span>`];return active==='all'?`<tr data-date="${r.date}"><td>${date}</td><td colspan="2"><div class="fichaje-pair" role="group" aria-label="Primer y último fichaje del ${dateLabel(r.date)}"><span>${r.first||'—'}</span>${edit||'<span></span>'}<span>${last}</span></div></td>${cells.slice(3).map(c=>`<td>${c}</td>`).join('')}</tr>`:`<tr>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`}).join('');$('table').classList.toggle('hidden',!visible.length);$('empty').classList.toggle('hidden',!!visible.length);$('empty').innerHTML=!rows.length?'<strong>Sin marcaciones disponibles</strong><p>Conectá Lenox para consultar este mes.</p>':active==='late'?'<strong>No hubo llegadas tarde</strong><p>Los primeros fichajes están dentro del horario de referencia.</p>':'<strong>No hay salidas anticipadas confirmadas</strong><p>Hoy y los días sin último fichaje siguen pendientes.</p>';
}
for(const id of['from','to'])$(id).addEventListener('change',()=>{if(!validMonth($(id).value)){ $(id).reportValidity();return }if(!validMonth($('from').value)||!validMonth($('to').value))return;if($('from').value>$('to').value)$(id==='from'?'to':'from').value=$(id).value;compute();if(connected)sync()});
for(const id of['start','end'])$(id).addEventListener('change',()=>{try{const a=minutes($('start').value),b=minutes($('end').value);if(b<=a)throw Error();start=a;end=b;$('schedule-error').classList.add('hidden');compute()}catch{$('schedule-error').classList.remove('hidden')}});
$('current-month').addEventListener('click',()=>{currentMonth();if(connected)sync()});document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>setFilter(b.dataset.filter)));$('late-link').addEventListener('click',()=>setFilter('late',true));$('early-link').addEventListener('click',()=>setFilter('early',true));
$('settings-open').addEventListener('click',()=>$('settings-dialog').showModal());
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));$('connect').addEventListener('click',()=>{$('settings-dialog').close();$('connection-dialog').showModal();callBridge('HELLO',{},2500).then(()=>{bridge=true;$('extension-state').textContent='Conector detectado en Chrome.'}).catch(()=>{$('extension-state').textContent='Instalá el conector en Chrome para conectar tu sesión.'})});
$('clear-data').addEventListener('click',()=>{$('settings-dialog').close();data=[];corrections={};extraOverrides={};remotePortalMarks=[];manualRemoteDays.clear();remoteDays.clear();source='empty';connected=false;loadedAt=null;try{sessionStorage.removeItem(RESUME_KEY)}catch{}$('source-title').textContent='Tus marcaciones, tu cuenta.';status('Lectura vaciada. No se modificaron fichajes en Lenox.');currentMonth()});
function callBridge(action,payload={},timeout=180000){const requestId=`${Date.now()}-${++requestNumber}`;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{requests.delete(requestId);reject(Error('No respondió el conector. Verificá que esté instalado en Chrome y que Lenox esté abierto.'))},timeout);requests.set(requestId,{resolve,reject,timer});window.postMessage({source:'demas-page',version:1,requestId,action,...payload},location.origin)})}
let connectorReadQueue=Promise.resolve();
function readThroughConnector(action,payload,timeout){
 const read=connectorReadQueue.then(()=>callBridge(action,payload,timeout));
 connectorReadQueue=read.catch(()=>{});
 return read;
}
window.addEventListener('message',event=>{if(event.source!==window||event.origin!==location.origin||event.data?.source!=='demas-extension')return;const message=event.data,request=requests.get(message.requestId);if(!request)return;clearTimeout(request.timer);requests.delete(message.requestId);if(message.error)request.reject(Error(message.error));else request.resolve(message.result)});
$('open-lenox').addEventListener('click',async()=>{try{await callBridge('OPEN',{},5000);bridge=true;$('extension-state').textContent='Lenox está abierto. Iniciá sesión allí y después pulsá Sincronizar.'}catch(e){$('extension-state').textContent=e.message}});
$('sync-lenox').addEventListener('click',()=>sync(true,true));$('refresh').addEventListener('click',()=>sync(false,true));
async function sync(fromDialog=false,full=false){
 if(busy)return;busy=true;$('refresh').disabled=true;status('Leyendo tu historial de Lenox…');if(fromDialog)$('extension-state').textContent='Leyendo tu historial…';
 try{const hello=await callBridge('HELLO',{},2500);connectorVersion=hello.version;updateConnectorNotice();if(compareVersions(connectorVersion,releaseInfo?.minimumConnectorVersion||MIN_CONNECTOR)<0)throw Error('Actualizá el conector desde Mi conexión para leer el historial completo.');
 const firstConnection=!connected&&source==='empty',history=full||!connected,current=localDate().slice(0,7);const result=await readThroughConnector(history?'HISTORY':'SYNC',history?{}:{from:current,to:current});if(!Array.isArray(result.records))throw Error('El conector devolvió una respuesta inesperada.');
 const incoming=result.records.length?parseMarks(result.records.map(r=>r.date+';'+r.first+';'+(r.last||'')).join('\n')):[];data=history?incoming:[...data.filter(r=>r.date.slice(0,7)!==current),...incoming];
 if(typeof result.accountName==='string'&&result.accountName.trim()){const nextName=result.accountName.trim().slice(0,100);if(nextName!==accountName){if(!accountName)migratePaySettings(nextName);const pending=!accountName?{corrections,extraOverrides,payments}:null;loadPersonal(nextName);if(pending){corrections={...corrections,...pending.corrections};extraOverrides={...extraOverrides,...pending.extraOverrides};payments={...payments,...pending.payments};savePersonal();try{sessionStorage.removeItem('demas-unidentified-personal')}catch{}}}}
 corrections={};extraOverrides={};
 source='lenox';connected=true;bridge=true;loadedAt=new Date();$('source-title').textContent=accountName||'Tu sesión de Lenox';status('Actualizado '+loadedAt.toLocaleString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})+' · '+result.markCount+' fichajes');if(firstConnection&&data.length&&!data.some(r=>r.date.slice(0,7)===$('from').value))setMonth(registeredMonths(data).at(-1));renderMonths();compute();if(fromDialog)$('connection-dialog').close();
 }catch(e){status('No se pudo actualizar: '+e.message+(loadedAt?' Se conserva la última lectura.':''));if(fromDialog)$('extension-state').textContent=e.message}
 finally{busy=false;$('refresh').disabled=false}
}
let lastAutomaticAttempt=0;
function automaticSync(){const now=new Date();if(document.hidden||!connected||busy||!automaticSyncDue(now,Math.max(lastAutomaticAttempt,loadedAt?.getTime()||0)))return;lastAutomaticAttempt=now.getTime();sync()}
setInterval(automaticSync,60000);
document.addEventListener('visibilitychange',automaticSync);
$('timezone-note').textContent=`Fechas y horarios según tu navegador: ${Intl.DateTimeFormat().resolvedOptions().timeZone}. No se interpretan como horas extras aprobadas por tu empleador.`;
if(document.modelContext?.registerTool){try{Promise.resolve(document.modelContext.registerTool({name:'set_month',title:'Seleccionar mes',description:'Selecciona un mes y año. No sincroniza Lenox ni transmite datos.',inputSchema:{type:'object',properties:{month:{type:'string'}},required:['month'],additionalProperties:false},annotations:{readOnlyHint:false},execute(input){if(!input||!validMonth(input.month))throw Error('Mes inválido');setMonth(input.month);compute();return{days:rows.length,...totals}}})).catch(()=>{})}catch{}}
setupSalary();restoreSession();
function renderTheme(){const dark=document.documentElement.dataset.theme==='dark',button=$('theme-toggle'),label=dark?'Cambiar a modo claro':'Cambiar a modo oscuro';button.setAttribute('aria-pressed',String(dark));button.setAttribute('aria-label',label);button.title=label;button.innerHTML=dark?'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>':'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20.4 14.3A8.5 8.5 0 0 1 9.7 3.6 8.5 8.5 0 1 0 20.4 14.3Z"/></svg>'}
$('theme-toggle').addEventListener('click',()=>{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;try{localStorage.setItem('demas-theme',theme)}catch{}renderTheme()});renderTheme();
$('details').querySelector('summary').addEventListener('click',()=>{if(!$('details').open)setFilter('all')});

function reviewMarkup(row){const reason=reviewReason(row);return reason?`<details class="review-detail"><summary>Revisá este día</summary><p>${reason}</p><p>Primer fichaje: ${row.first}<br>Último fichaje: ${row.last||'No disponible'}</p><p>El conector entrega el primer y último fichaje, no los registros intermedios. Este aviso no cambia el cálculo.</p></details>`:''}
function setupSalary(){
 $('salary-category').replaceChildren(new Option('Elegí tu categoría',''),...Array.from({length:10},(_,i)=>new Option('Categoría '+(i+1),String(i+1))));
 $('salary-hire').max=localDate().slice(0,7);
 const multiplier = $('saturday-multiplier');
 let saturdayMultiplier = DEFAULT_SATURDAY_MULTIPLIER;
 try {
  const saved = JSON.parse(localStorage.getItem('demas-salary-settings') || 'null');
  if (saved) {
   $('salary-category').value = String(saved.category || '');
   $('salary-hire').value = (saved.hireDate || '').slice(0,7);
   if (validSaturdayMultiplier(saved.saturdayMultiplier)) saturdayMultiplier = saved.saturdayMultiplier;
  }
 } catch {}
 multiplier.value = String(saturdayMultiplier);
 for (const id of ['salary-category','salary-hire','saturday-multiplier']) $(id).addEventListener('change', () => {
  if (validSaturdayMultiplier(multiplier.valueAsNumber)) {
   saturdayMultiplier = multiplier.valueAsNumber;
   try {
    localStorage.setItem('demas-salary-settings',JSON.stringify({category:$('salary-category').value,hireDate:$('salary-hire').value,saturdayMultiplier}));
   } catch {}
  }
  renderSalary();
 });
 $('salary-open').addEventListener('click',()=>{$('salary-panel').showModal()});
 $('salary-source').href=WAGE_SOURCE;$('salary-table').href=WAGE_IMAGE;
 try{const saved=JSON.parse(localStorage.getItem('demas-wage-photo')||'[]');photoScales=checkedScales(saved);wageScales=mergeWages(SCALES,photoScales)}catch{}
 $('wage-photo').addEventListener('change',readPhoto);
 document.addEventListener('paste',event=>{if(!$('salary-panel').open||$('wage-photo').disabled)return;const item=[...(event.clipboardData?.items||[])].find(item=>item.type.startsWith('image/'));const file=item?.getAsFile();if(!file)return;event.preventDefault();$('wage-photo-details').open=true;readPhoto(file)});
 $('wage-apply').addEventListener('click',()=>{if(!wageCandidate)return;photoScales=mergeWages(photoScales,wageCandidate);wageScales=mergeWages(wageScales,wageCandidate);try{localStorage.setItem('demas-wage-photo',JSON.stringify(photoScales))}catch{}$('wage-photo-preview').hidden=true;$('wage-photo-status').textContent='Tabla aplicada solo en este navegador.';wageCandidate=null;renderSalary()});
 checkWages();setInterval(checkWages,60*60*1000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkWages()});
}
function mergeWages(first,last){return [...new Map([...first,...last].map(s=>[s.month,s])).values()].sort((a,b)=>a.month.localeCompare(b.month))}
function checkedScales(scales){if(!Array.isArray(scales)||scales.length>240)throw Error('Escalas inválidas');for(const s of scales){if(!validMonth(s.month)||!Array.isArray(s.hourly)||s.hourly.length!==11||!Number.isFinite(s.seniority)||s.seniority<=0||s.seniority>10000000)throw Error('Tabla inválida');for(let i=1;i<=10;i++)if(!Number.isFinite(s.hourly[i])||s.hourly[i]<=0||s.hourly[i]>10000000||(i>1&&s.hourly[i]<=s.hourly[i-1]))throw Error('Categorías inválidas')}return scales}
async function checkWages(){
 if(document.hidden||Date.now()-lastWageCheck<60000)return;lastWageCheck=Date.now();
 let downloaded=false;
 try{const response=await fetch(new URL('./wages.json?t='+Date.now(),location.href),{cache:'no-store'});if(!response.ok)throw Error();const info=await response.json();wageScales=mergeWages(mergeWages(SCALES,photoScales),checkedScales(info.scales));renderSalary();downloaded=true}catch{}
 if(!downloaded){$('salary-source-check').textContent='No se pudo actualizar la tabla salarial. Podés adjuntar o pegar una foto.';return}
 try{const response=await fetch(new URL('./fgb-status.json?t='+Date.now(),location.href),{cache:'no-store'});if(!response.ok)throw Error();const info=await response.json();if(!/^\d{4}-\d{2}-\d{2}$/.test(info.checkedAt))throw Error();
 const stale=Date.now()-new Date(info.checkedAt+'T00:00:00Z').getTime()>3*24*60*60*1000;
 $('salary-source-check').textContent=info.needsVerification?'No se pudo leer la nueva tabla de FGB. Adjuntá una foto de las paritarias para revisarla.':stale?'La última comprobación de FGB es del '+dateLabel(info.checkedAt)+'. Podés adjuntar una tabla más nueva.':'Tablas FGB comprobadas el '+dateLabel(info.checkedAt)+'. Lectura automática una vez al día.';
 $('salary-source-check').classList.toggle('red',!!info.needsVerification||stale);
 if(info.needsVerification)$('wage-photo-details').open=true;
 }catch{$('salary-source-check').textContent='No se pudo comprobar la fuente FGB. Podés adjuntar una foto de las paritarias.'}
}
async function readPhoto(pasted){
 const file=pasted instanceof File?pasted:$('wage-photo').files[0];if(!file)return;$('wage-photo-preview').hidden=true;wageCandidate=null;$('wage-photo').disabled=true;
 try{const detected=checkedScales(await readWagePhoto(file,text=>$('wage-photo-status').textContent=text));wageCandidate=detected.map(s=>({...s,source:WAGE_SOURCE,image:WAGE_IMAGE,method:'photo'}));
 const money=n=>n.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
 $('wage-photo-values').replaceChildren(...wageCandidate.map(s=>{const box=document.createElement('div'),title=document.createElement('h3'),table=document.createElement('table');title.textContent=monthLabel(s.month);const head=document.createElement('thead');head.innerHTML='<tr><th>Categoría</th><th>Valor por hora</th></tr>';const body=document.createElement('tbody');for(let i=1;i<=10;i++){const tr=document.createElement('tr');for(const val of [String(i),'$ '+money(s.hourly[i])]){const td=document.createElement('td');td.textContent=val;tr.append(td)}body.append(tr)}table.append(head,body);const note=document.createElement('p');note.textContent='Antigüedad por año: $ '+money(s.seniority);box.append(title,table,note);return box}));
 $('wage-photo-preview').hidden=false;$('wage-photo-status').textContent='Revisá que los valores y meses coincidan con tu foto antes de aplicarlos.';
 }catch(e){console.warn('Lectura de paritarias:',e.message);$('wage-photo-status').textContent='No se pudo leer con certeza. Probá con el cuadro completo y nítido; verificá también tu conexión para cargar el lector.'}
 finally{$('wage-photo').disabled=false;$('wage-photo').value=''}
}
function saveMonthPayAdjustments(entries){
 const month=$('from').value,settings=paySettings();
 if(entries.length)settings[month]=entries;
 else delete settings[month];
 localStorage.setItem(paySettingsKey(),JSON.stringify(settings));
 renderMonths();
 renderSalary();
}

function renderPayAdjustments(entries,money){
 const list=$('salary-adjustment-list');
 list.hidden=!entries.length;
 list.replaceChildren(...entries.map(entry=>{
  const item=document.createElement('li'),name=document.createElement('span'),amount=document.createElement('strong'),remove=document.createElement('button');
  const type=entry.kind==='additional'?'Adicional':'Cuota';
  name.textContent=entry.label?type+' · '+entry.label:type;
  amount.textContent=money(entry.cents/100*(entry.kind==='additional'?1:-1));
  remove.type='button';remove.className='edit-small';remove.textContent='Quitar';
  remove.setAttribute('aria-label','Quitar '+name.textContent);
  remove.addEventListener('click',()=>{
   try{
    saveMonthPayAdjustments(entries.filter(candidate=>candidate.id!==entry.id));
    $('salary-adjustment-status').textContent='Ajuste quitado.';
   }catch{$('salary-adjustment-status').textContent='No se pudo guardar el cambio en este navegador.'}
  });
  item.append(name,amount,remove);
  return item;
 }));
}
function renderSalary(){
 salaryPdfReport=null;
 const category=Number($('salary-category').value),hireDate=$('salary-hire').value;
 $('salary-result').hidden=true;
 const saturdayMultiplier = $('saturday-multiplier').valueAsNumber;
 if (!validSaturdayMultiplier(saturdayMultiplier)) {
  $('salary-status').textContent = 'Ingresá un multiplicador de sábado mayor que cero.';
  return;
 }
 if(!category||!hireDate){$('salary-status').textContent='Elegí tu categoría y fecha de ingreso para calcular.';return}
 try{
 const lateCount=rows.filter(r=>!r.saturday&&r.late>0).length,earlyCount=rows.filter(r=>!r.saturday&&r.early>0).length;
 const r=salaryEstimate({month:$('from').value,category,hireDate:hireDate+'-01',netMinutes:totals.net||0,nonworkingMinutes:Math.min(totals.extra||0,nonworkingExtras()),saturdayMinutes:saturday.minutes||0,holidayMinutes:holiday.minutes||0,remoteMinutes,remoteSaturdayMinutes,remoteHolidayMinutes,saturdayMultiplier,lateCount,earlyCount,hasAttendance:rows.length>0&&(source==='lenox'||rows.some(r=>r.manual)),scales:wageScales});
 const money=n=>n.toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2,maximumFractionDigits:2});
 const payEntries=paySettings()[r.month]||[];
 const adjusted=applyPayAdjustments(r.total,payEntries);
 renderPayAdjustments(payEntries,money);
 $('salary-result').hidden=false;$('salary-total').textContent=money(adjusted.total);$('salary-total-label').textContent=r.hasAttendance?'Total estimado':(remoteMinutes||remoteSaturdayMinutes||remoteHolidayMinutes)?'Subtotal con extras remotas':'Subtotal sin asistencia';
 $('salary-month').textContent=monthLabel(r.month);$('salary-scale').textContent=(r.carried?'Última escala disponible: ':'Escala: ')+monthLabel(r.scaleMonth)+(r.method==='photo'?' · Foto revisada por vos':'');
 for(const[id,url]of [['salary-source',r.source],['salary-table',r.image]]){$(id).hidden=r.method==='photo';try{const parsed=new URL(url);if(parsed.protocol==='https:'&&parsed.hostname==='fgb.org.ar')$(id).href=parsed.href}catch{}}
 $('salary-rate').textContent=money(r.rate)+' / h';
 $('salary-paid').value=payments[r.month]===undefined?'':String(payments[r.month]);const remaining=paymentBalance(adjusted.total,payments[r.month]||0);$('salary-remaining-label').textContent=remaining<0?'Cobrado de más':'Falta cobrar';$('salary-remaining').textContent=money(Math.abs(remaining));$('salary-remaining').style.color=remaining<0?'var(--red)':'var(--green)';
 const decimal=n=>n.toLocaleString('es-AR',{maximumFractionDigits:2});
 const unitHours=n=>decimal(n/60)+' h';
 const ordinaryNote='Presenciales '+plain(r.lenoxExtraMinutes)+(remoteMinutes?' · Remoto '+plain(remoteMinutes):'')+
  ' · Sábados '+plain(r.paidSaturdayMinutes)+(remoteSaturdayMinutes?' (remoto '+plain(remoteSaturdayMinutes)+')':'')+(r.paidSaturdayMinutes?' ×'+decimal(saturdayMultiplier):'');
 const holidayMinutes=r.lenoxHolidayMinutes+remoteHolidayMinutes;
 const holidayNote=hourSources(r.lenoxHolidayMinutes,remoteHolidayMinutes);
 const entries=[
  ['Horas de sueldo base',r.days+' días × 9 h',unitHours(r.days*9*60),r.base],
  ['Horas extra',`Real ${plain(r.paidExtraMinutes)} · ${ordinaryNote}`,decimal(r.extraPaidHours)+' h',r.extraPay],
  ['Horas de feriados nacionales',`Real ${plain(holidayMinutes)} · ${holidayNote} · ×2`,decimal(r.holidayPaidHours)+' h',r.holidayPay],
  ['Antigüedad',money(r.seniorityRate)+' por año',decimal(r.years)+' años',r.seniority],
  ['Presentismo','25% · '+lateCount+' llegadas tarde · '+earlyCount+' salidas anticipadas',r.hasAttendance?(r.eligible?'1':'0'):'—',r.presentism],
 ];
 if(r.deductedMinutes)entries.push(['Descuento de saldo','Horas presenciales a valor normal',unitHours(r.deductedMinutes),r.deduction]);
 if(adjusted.additions)entries.push(['Adicionales','',String(payEntries.filter(entry=>entry.kind==='additional').length),adjusted.additions]);
 if(adjusted.installments)entries.push(['Cuotas','Descuentos',String(payEntries.filter(entry=>entry.kind==='installment').length),-adjusted.installments]);
 $('salary-identity').textContent=accountName;
 const metadata=[['Período',monthLabel(r.month)],['Ingreso',monthLabel(hireDate)],['Categoría',String(category)],
  ['Valor hora',money(r.rate)],['Horas base por día','9 h'],['Días base',String(r.days)],['Antigüedad por año',money(r.seniorityRate)]];
 $('salary-meta').replaceChildren(...metadata.map(([label,value])=>{
  const cell=document.createElement('div'),term=document.createElement('dt'),description=document.createElement('dd');
  term.textContent=label;description.textContent=value;cell.append(term,description);return cell;
 }));
 $('salary-breakdown').replaceChildren(...entries.map(([label,note,units,value])=>{
  const row=document.createElement('tr'),concept=document.createElement('th'),detail=document.createElement('small'),quantity=document.createElement('td'),amount=document.createElement('td');
  concept.scope='row';concept.textContent=label;detail.textContent=note;concept.append(detail);
  quantity.textContent=units;amount.textContent=money(value);if(value<0)amount.className='red';
  row.append(concept,quantity,amount);return row;
 }));
 $('salary-table-total').textContent=money(adjusted.total);
 const notes=[];if(!r.hasAttendance)notes.push('Falta la asistencia de Lenox.');else if(r.provisional)notes.push('Mes en curso.');
 if(rows.some(x=>x.pending||reviewReason(x)))notes.push('Hay fichajes por revisar.');
 if(r.paidExtraMinutes%60||holidayMinutes%60)notes.push('Extras y feriados liquidados en horas redondeadas.');
 notes.push('Estimación sin aportes, retenciones ni aguinaldo.');
 $('salary-status').textContent=notes.join(' ');
 salaryPdfReport={name:accountName,metadata,entries:entries.map(([label,detail,units,value])=>[label,detail,units,money(value)]),total:money(adjusted.total),notes:notes.join(' ')};
 }catch(e){$('salary-status').textContent=e.message}
}
function renderEnhancements(){
 const reviewCount=rows.filter(r=>reviewReason(r)).length;
 $('review-note').textContent=reviewCount?`${reviewCount} ${reviewCount===1?'día para revisar':'días para revisar'}. Se señalan fichajes sin salida y descuentos de 2 horas o más; pueden ser correctos. El saldo conserva las reglas habituales.`:'El detalle usa el primer y último fichaje de cada día.';
 if(extraOverrides[$('from').value]!==undefined)$('review-note').textContent+=' Extras del mes ajustadas manualmente. El detalle y el calendario conservan los minutos de cada fichaje; el ajuste figura en Resumen del Excel.';
 $('export-excel').disabled=false;
 $('clear-data').title='Vacía la lectura de esta pestaña y pausa la sincronización. No borra ni modifica fichajes en Lenox.';
}
function shiftMonth(delta){const value=neighboringMonth($('from').value,delta,calendarRecords());if(!value)return;setMonth(value);setFilter('all');compute();renderMonths()}
$('previous-month').addEventListener('click',()=>shiftMonth(-1));$('next-month').addEventListener('click',()=>shiftMonth(1));
function downloadExport(content,type,extension,prefix='demas'){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=`${prefix}-${$('from').value}.${extension}`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
$('salary-pdf').addEventListener('click',()=>{
 if(salaryPdfReport)downloadExport(makeSalaryPdf(salaryPdfReport),'application/pdf','pdf','demas-haberes');
});
$('export-excel').addEventListener('click',()=>{
 const month=$('from').value;
 const days=monthDays(month,rows).map(row=>{
  const remote=remoteDays.get(row.date);
  return {...row,remoteMinutes:remote?.minutes||0,remotePending:remote?.pending||false};
 });
 const workbook=makeXlsx(days,{...totals,month,saturday:saturday.minutes||0,holiday:holiday.minutes||0},accountName);
 downloadExport(workbook,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','xlsx');
});
function showChartTooltip(event){const day=event.target.closest('.day');if(!day)return;const tooltip=$('chart-tooltip');tooltip.textContent=day.dataset.tooltip;tooltip.hidden=false;const box=day.getBoundingClientRect();tooltip.style.left=Math.max(12,Math.min(box.left+box.width/2-150,innerWidth-312))+'px';tooltip.style.top=Math.max(12,box.top-64)+'px'}
$('chart').addEventListener('pointerover',showChartTooltip);$('chart').addEventListener('focusin',showChartTooltip);
$('chart').addEventListener('pointerleave',()=>{$('chart-tooltip').hidden=true});$('chart').addEventListener('focusout',()=>{$('chart-tooltip').hidden=true});
window.addEventListener('scroll',()=>{$('chart-tooltip').hidden=true},{passive:true});
function restoreSession(){
 try{const pending=JSON.parse(sessionStorage.getItem('demas-unidentified-personal')||'null');if(pending){payments=pending.payments||{}}}catch{}
 currentMonth();
 try{const raw=sessionStorage.getItem(RESUME_KEY);if(!raw)return;sessionStorage.removeItem(RESUME_KEY);const saved=JSON.parse(raw);if(!saved||Date.now()-saved.savedAt>30*60*1000||!Array.isArray(saved.data))return;
 data=saved.data.length?parseMarks(saved.data.map(r=>r.date+';'+r.first+';'+(r.last||'')).join('\n')):[];
 if(saved.start&&saved.end&&minutes(saved.end)>minutes(saved.start)){start=minutes(saved.start);end=minutes(saved.end);$('start').value=saved.start;$('end').value=saved.end}
 loadPersonal(typeof saved.accountName==='string'?saved.accountName:'');if(!accountName&&saved.personal){payments=saved.personal.payments||{}}
 source=data.length?'lenox':'empty';loadedAt=saved.loadedAt?new Date(saved.loadedAt):null;
 if(validMonth(saved.month))setMonth(saved.month);renderMonths();compute();setFilter(['all','late','early'].includes(saved.active)?saved.active:'all');$('details').open=!!saved.detailsOpen;
 if(data.length){$('source-title').textContent='Última lectura de Lenox';status('Lectura conservada al actualizar. '+(loadedAt?'Actualizado '+loadedAt.toLocaleString('es-AR')+'. ':'')+'Verificando conexión…')}
 }catch{status('No se pudo recuperar la lectura. Volvé a sincronizar con Lenox.')}
}
function updateConnectorNotice(){
 const required=releaseInfo?.minimumConnectorVersion||MIN_CONNECTOR;
 const old=connectorVersion!==null&&compareVersions(connectorVersion,required)<0;
 $('connector-update').hidden=!old;
 $('connector-update-description').textContent=old?`Tenés la versión ${connectorVersion||'desconocida'}. Necesitás la ${required}. Descargá el ZIP nuevo, reemplazá los archivos de la carpeta y recargá la extensión en Chrome.`:'';
}
$('connector-help').addEventListener('click',()=>$('connect').click());
let lastReleaseCheck=0,checkingRelease=false,dismissedVersion='';
async function checkRelease(){
 if(document.hidden||checkingRelease||Date.now()-lastReleaseCheck<60000)return;
 checkingRelease=true;lastReleaseCheck=Date.now();
 try{const response=await fetch(new URL(`./version.json?t=${Date.now()}`,location.href),{cache:'no-store'});if(!response.ok)return;const info=await response.json();if(typeof info.version!=='string'||!/^\d+(\.\d+){0,3}$/.test(info.version))return;
 if(info.minimumConnectorVersion&&!/^\d+(\.\d+){0,3}$/.test(info.minimumConnectorVersion))return;releaseInfo=info;
 $('update-description').textContent=typeof info.message==='string'?info.message.slice(0,400):'Hay una nueva versión disponible.';
 $('web-update').hidden=compareVersions(info.version,APP_VERSION)<=0||dismissedVersion===info.version;updateConnectorNotice();
 }catch{/* Una falla de red no interrumpe los fichajes. */}finally{checkingRelease=false}
}
$('update-later').addEventListener('click',()=>{dismissedVersion=releaseInfo?.version||'';$('web-update').hidden=true});
$('update-now').addEventListener('click',()=>{
 $('update-error').hidden=true;if(busy){$('update-error').textContent='Esperá a que termine la lectura de Lenox y volvé a pulsar Actualizar ahora.';$('update-error').hidden=false;return}
 try{sessionStorage.setItem(RESUME_KEY,JSON.stringify({savedAt:Date.now(),data,month:$('from').value,start:$('start').value,end:$('end').value,active,detailsOpen:$('details').open,loadedAt:loadedAt?.toISOString(),accountName,personal:{payments}}))}
 catch{$('update-error').textContent='No se pudo conservar la lectura. La página no se recargó. Exportá el Excel antes de volver a abrir DeMás.';$('update-error').hidden=false;return}
 location.reload();
});
setInterval(checkRelease,5*60*1000);document.addEventListener('visibilitychange',checkRelease);checkRelease();


function openEdit(date=null){editing=date;const extra=date===null;$('edit-title').textContent=extra?'Horas extra presenciales sin sábados':dateLabel(date);$('edit-marks-fields').hidden=extra;$('edit-extra-fields').hidden=!extra;$('edit-first').required=false;$('edit-hours').required=extra;$('edit-minutes').required=extra;const r=mergeCorrections(data,corrections).find(r=>r.date===date);$('edit-first').value=r?.first||'';$('edit-last').value=r?.last||'';$('edit-hours').value=Math.floor((totals.extra||0)/60);$('edit-minutes').value=(totals.extra||0)%60;$('edit-error').textContent='';$('edit-note').textContent=extra?'Ajuste temporal del mes. Se descartan los cambios al recargar o actualizar desde Lenox. No altera fichajes ni sábados.':'Corrección temporal: recalcula el resumen, sueldo y Excel. Se descarta al recargar o actualizar desde Lenox.';$('edit-dialog').showModal()}
$('edit-extra').addEventListener('click',()=>openEdit());
$('tbody').addEventListener('click',event=>{const button=event.target.closest('[data-edit-day]');if(button)openEdit(button.dataset.editDay)});
$('edit-form').addEventListener('submit',event=>{event.preventDefault();const previous={corrections,extraOverrides};try{if(editing===null){const n=Number($('edit-hours').value)*60+Number($('edit-minutes').value);if(!Number.isInteger(n)||Number($('edit-hours').value)<0||Number($('edit-minutes').value)<0||Number($('edit-minutes').value)>59||n>60000)throw Error('Ingresá horas y minutos válidos.');extraOverrides={...extraOverrides,[$('from').value]:n}}else{const candidate={...corrections,[editing]:{first:$('edit-first').value,last:$('edit-last').value}};mergeCorrections(data,candidate);corrections=candidate}renderMonths();compute();$('edit-dialog').close()}catch(e){corrections=previous.corrections;extraOverrides=previous.extraOverrides;$('edit-error').textContent=e.message}});
$('edit-reset').addEventListener('click',()=>{const previous={corrections,extraOverrides};try{if(editing===null){extraOverrides={...extraOverrides};delete extraOverrides[$('from').value]}else{corrections={...corrections};delete corrections[editing]}renderMonths();compute();$('edit-dialog').close()}catch(e){corrections=previous.corrections;extraOverrides=previous.extraOverrides;$('edit-error').textContent=e.message}});
$('salary-adjustment-form').addEventListener('submit',event=>{
 event.preventDefault();
 const form=event.currentTarget;
 const item={id:crypto.randomUUID(),kind:$('salary-adjustment-kind').value,label:$('salary-adjustment-label').value.trim(),cents:Math.round($('salary-adjustment-amount').valueAsNumber*100)};
 if(!validPayAdjustment(item)){
  $('salary-adjustment-status').textContent='Ingresá un importe válido.';
  return;
 }
 try{
  const monthly=paySettings()[$('from').value]||[];
  saveMonthPayAdjustments([...monthly,item]);
  form.reset();
  $('salary-adjustment-status').textContent='Ajuste guardado para '+monthLabel($('from').value)+'.';
 }catch{$('salary-adjustment-status').textContent='No se pudo guardar el ajuste en este navegador.'}
});

$('salary-paid').addEventListener('change',()=>{const month=$('from').value,previous=payments;try{const paid=Number($('salary-paid').value);paymentBalance(0,paid);payments={...payments,[month]:paid};savePersonal();renderSalary()}catch(e){payments=previous;$('salary-paid').value=String(payments[month]||'');$('salary-status').textContent=e.message}});

$('nav-marks').addEventListener('click',()=>setFilter('all',true));
$('chart').addEventListener('click',event=>{const day=event.target.closest('[data-calendar-day]');if(!day)return;setFilter('all',true);const row=[...$('tbody').rows].find(row=>row.dataset.date===day.dataset.calendarDay);if(row){row.classList.add('highlight-row');row.scrollIntoView({block:'center',behavior:'auto'});setTimeout(()=>row.classList.remove('highlight-row'),2500)}});

$('remote-open').addEventListener('click',()=>{
 $('remote-date').max=localDate();
 $('remote-date').value=$('from').value===localDate().slice(0,7)?localDate():$('from').value+'-01';
 showManualRemote();
 $('remote-dialog').showModal();
});
function showManualRemote(){
 const marks=manualRemoteDays.get($('remote-date').value);
 $('remote-first').value=marks?.[0].time||'';
 $('remote-last').value=marks?.[1].time||'';
 $('remote-reset').disabled=!marks;
}
$('remote-date').addEventListener('change',showManualRemote);
$('remote-form').addEventListener('submit',event=>{
 event.preventDefault();
 try{
  const day=$('remote-date').value;
  manualRemoteDays.set(day,manualRemoteMarks(day,$('remote-first').value,$('remote-last').value));
  setMonth(day.slice(0,7));
  updateRemoteCalendar();
  showManualRemote();
  $('remote-status').textContent='Fichaje remoto guardado para '+dateLabel(day)+'.';
 }catch(error){$('remote-status').textContent=error.message}
});
$('remote-reset').addEventListener('click',()=>{
 manualRemoteDays.delete($('remote-date').value);
 updateRemoteCalendar();
 showManualRemote();
 $('remote-status').textContent='Carga manual quitada.';
});
function remoteReadStatus(message,showInSummary=true){
 $('remote-sync-status').hidden=!showInSummary;
 $('remote-sync-status').textContent=showInSummary?message:'';
 $('remote-status').textContent=message;
}

async function importRemote({automatic=false,version}={}){
 const button=$('remote-import');
 if(button.disabled)return;
 button.disabled=true;
 remoteReadStatus('Leyendo fichajes remotos…');
 try{
  version ??= (await callBridge('HELLO',{},2500)).version;
  if(compareVersions(version,'0.3.8')<0)throw Error('Actualizá el conector desde Mi conexión para leer los fichajes remotos.');
  const response=await readThroughConnector('READ_REMOTE',{},70000);
  const imported=portalRemoteMarks(response.items);
  remotePortalMarks=imported;
  if(!automatic&&imported.length&&!imported.some(mark=>mark.date.startsWith($('from').value)))setMonth(registeredMonths(imported).at(-1));
  updateRemoteCalendar();
  remoteReadStatus(imported.length?`Marcaciones recientes importadas: ${imported.length}.`:'El portal no muestra fichajes remotos recientes.',false);
 }catch(error){remoteReadStatus(error.message)}
 finally{button.disabled=false}
}

$('remote-import').addEventListener('click',()=>importRemote());

function startLenoxWhenVisible(){
 if(document.hidden){
  const onVisible=()=>{
   if(document.hidden)return;
   document.removeEventListener('visibilitychange',onVisible);
   if(!connected)sync();
  };
  document.addEventListener('visibilitychange',onVisible);
 }else if(!connected)sync();
}

async function loadAttendance(){
 try{
  const hello=await callBridge('HELLO',{},2500);
  bridge=true;
  connectorVersion=hello.version;
  updateConnectorNotice();
  await importRemote({automatic:true,version:hello.version});
  startLenoxWhenVisible();
 }catch{
  remoteReadStatus('El conector no respondió. Revisá Mi conexión para cargar los fichajes remotos.');
  if(data.length)status('Lectura conservada. El conector no respondió; abrí Mi conexión para volver a sincronizar.');
 }
}
loadAttendance();
