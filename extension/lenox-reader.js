(() => {
 if (globalThis.__demasReader) return {ready:true};
 globalThis.__demasReader = true;

 const months = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
 const monthPattern = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;
 const pad = value => String(value).padStart(2,'0');
 const isoDate = value => value.getFullYear()+'-'+pad(value.getMonth()+1)+'-'+pad(value.getDate());
 const visible = element => Boolean(element?.getClientRects().length);
 const normalized = text => text.normalize('NFC').trim().replace(/\s+/g,' ');
 const control = (root, name) => root.querySelector(`[data-qa="ui-fecha-${name}"]`);
 const daySelector = '[data-qa="ui-fecha-dia"][data-fecha]';
 const cardMenuSelector = 'button[aria-label="Opciones de marcación"]';

 async function waitFor(check, error, timeout=22000) {
  const deadline = Date.now()+timeout;
  while (Date.now()<deadline) {
   const result = check();
   if (result) return result;
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error(error);
 }

 function historyPanel() {
  if (location.pathname.startsWith('/login') || [...document.querySelectorAll('input[type="password"]')].some(visible)) {
   throw Error('Iniciá sesión directamente en Lenox y volvé a sincronizar.');
  }
  const heading = [...document.querySelectorAll('h2')].find(el=>visible(el)&&normalized(el.textContent)==='Historial');
  for (let panel=heading?.parentElement; panel; panel=panel.parentElement) {
   if (visible(control(panel,'desde')) && visible(control(panel,'hasta'))) return panel;
  }
 }

 function calendarDays() {
  return [...document.querySelectorAll(daySelector)].filter(visible);
 }

 async function selectDate(panel, name, date) {
  const field = control(panel,name);
  if (field.dataset.fecha===date) return;
  field.click();
  await waitFor(()=>calendarDays().length,'No se abrió el calendario de Lenox.');
  for (let step=0; step<125; step++) {
   const days = calendarDays();
   const target = days.find(day=>day.dataset.fecha===date && !day.disabled && day.getAttribute('aria-disabled')!=='true');
   if (target) {
    target.click();
    await waitFor(()=>!calendarDays().length && control(panel,name).dataset.fecha===date,'Lenox no confirmó la fecha solicitada.');
    return;
   }
   if (!days.length) throw Error('Se cerró el calendario antes de elegir la fecha.');
   const shown = days[Math.floor(days.length/2)].dataset.fecha;
   const backwards = date<shown;
   const unit = date.slice(0,4)===shown.slice(0,4) ? 'mes' : 'anio';
   const move = [...document.querySelectorAll(`[data-qa="ui-fecha-${unit}-${backwards?'anterior':'siguiente'}"]`)].find(visible);
   if (!move || move.disabled) throw Error('Lenox no permite seleccionar la fecha solicitada.');
   const firstDay = days[0].dataset.fecha;
   move.click();
   await waitFor(()=>calendarDays()[0]?.dataset.fecha!==firstDay && calendarDays().length,'Lenox no avanzó al período solicitado.');
  }
  throw Error('No se pudo alcanzar el período solicitado en el calendario de Lenox.');
 }

 function markingDate(label) {
  const text = normalized(label).toLowerCase();
  let day, month, year;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const numeric = /(?:^|\s)(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(text);
  const written = /(?:^|\s)(\d{1,2}) de ([a-z]+) de(?:l)? (\d{4})$/.exec(text);
  if (iso) [,year,month,day]=iso;
  else if (numeric) [,day,month,year]=numeric;
  else if (written) {
   [,day,month,year]=written;
   month=months.indexOf(month)+1;
  } else throw Error('No se pudo interpretar una fecha del historial de Lenox.');
  const date = year+'-'+pad(month)+'-'+pad(day);
  const parsed = new Date(date+'T12:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==date) {
   throw Error('Lenox mostró una fecha inválida.');
  }
  return date;
 }

 function markingTime(label) {
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?(?:\s*([ap])\.?\s*m\.?)?$/i.exec(normalized(label));
  if (!match) throw Error('No se pudo interpretar un horario del historial de Lenox.');
  const [,hours,minutes,,period]=match;
  const hour=Number(hours);
  if (hour>23 || (period&&(hour<1||hour>12))) throw Error('Lenox mostró un horario inválido.');
  return pad(period ? hour%12+(period.toLowerCase()==='p'?12:0) : hour)+':'+minutes;
 }

 function readCard(menu) {
  const fields = [...menu.parentElement.querySelectorAll('p')];
  const time = fields[1]?.querySelector('span');
  if (!fields[0] || !time) throw Error('Cambió el formato de una tarjeta de Marcaciones.');
  return {date:markingDate(fields[0].textContent),time:markingTime(time.textContent)};
 }

 function readVisibleMarks(panel) {
  const text = normalized(panel.innerText);
  if (/Cargando marcaciones/i.test(text)) return null;
  const count = text.match(/\b(\d+)\s+registros?\b/i);
  const cards = [...panel.querySelectorAll(cardMenuSelector)].filter(visible);
  if (!count && !cards.length && /No hay marcaciones en el periodo elegido|No hay marcaciones en el período elegido/i.test(text)) return [];
  if (!count) return null;
  if (Number(count[1])!==cards.length) throw Error('La cantidad de tarjetas de Lenox no coincide con el total del historial.');
  return cards.map(readCard);
 }

 async function read(from,to) {
  if (!monthPattern.test(from)||!monthPattern.test(to)||from>to) throw Error('Período inválido.');
  const panel = await waitFor(historyPanel,'No se encontró el Historial de Marcaciones en Lenox.');
  panel.querySelector('h2')?.scrollIntoView({block:'nearest'});
  const [year,month]=to.split('-').map(Number);
  const last=new Date(0);
  last.setFullYear(year,month,0);
  const today=isoDate(new Date()), since=from+'-01', end=[isoDate(last),today].sort()[0];
  if (since>end) throw Error('La fecha solicitada está en el futuro.');

  // Lenox ajusta el otro extremo si las fechas se cruzan. Elegimos primero el extremo exterior.
  if (end<control(panel,'desde').dataset.fecha) {
   await selectDate(panel,'desde',since);
   await selectDate(panel,'hasta',end);
  } else {
   await selectDate(panel,'hasta',end);
   await selectDate(panel,'desde',since);
  }
  const marks = await waitFor(()=>{
   if (control(panel,'desde')?.dataset.fecha!==since || control(panel,'hasta')?.dataset.fecha!==end) return null;
   return readVisibleMarks(panel);
  },'Lenox no terminó de cargar el historial del período solicitado.',45000);
  const grouped = new Map();
  for (const {date,time} of marks) {
   if (date<since || date>end) throw Error('Lenox todavía muestra marcaciones de otro período.');
   if (!grouped.has(date)) grouped.set(date,[]);
   grouped.get(date).push(time);
  }
  const records = [...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([date,times])=>{
   times.sort();
   return {date,first:times[0],last:times.length>1?times.at(-1):''};
  });
  const account = document.body.innerText.match(/(?:^|\n)\s*([\p{L}][\p{L} .’'-]{1,99}?)\s+Versi[oó]n\s+\d/iu);
  return {accountName:account?.[1]?.trim()||'',records,markCount:marks.length,from,to,readAt:new Date().toISOString()};
 }

 chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (sender.id!==chrome.runtime.id || message.source!=='demas-background' || message.action!=='READ') return false;
  read(message.from,message.to).then(result=>reply({result})).catch(error=>reply({error:error.message}));
  return true;
 });
 return {ready:true};
})();
