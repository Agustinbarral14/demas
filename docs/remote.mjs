import {holidayType} from './holidays.mjs?v=0.6.5';
import {localDate,minutes,normalizeDate} from './core.mjs';

export const REMOTE_MULTIPLIER = 1.5;
const movementKinds = {
 'entrada':'entry',
 'salida a almuerzo / pausa':'break_start',
 'regreso de pausa':'break_end',
 'salida':'exit'
};

export function portalRemoteMarks(items, today=localDate()) {
 if (!Array.isArray(items)) throw Error('El portal no devolvió una lista de fichajes.');
 return items.map(({date,time,movement})=>{
  const normalizedDate = normalizeDate(date);
  const kind = movementKinds[movement.trim().toLowerCase()];
  minutes(time);
  if (!Object.hasOwn(movementKinds,movement.trim().toLowerCase()) || normalizedDate>today) {
   throw Error('El portal mostró un fichaje remoto que DeMás no pudo interpretar.');
  }
  return {date:normalizedDate,time,kind};
 });
}

export function manualRemoteMarks(date, start, end, today=localDate()) {
 date=normalizeDate(date);
 if (date>today || minutes(end)<=minutes(start)) throw Error('Ingresá una fecha válida y una salida posterior a la entrada.');
 return [{date,time:start,kind:'entry'},{date,time:end,kind:'exit'}];
}

export function summarizeRemote(marks) {
 const days = new Map();
 const unique = new Map(marks.map(mark=>[[mark.date,mark.time,mark.kind].join('|'),mark]));
 for (const mark of unique.values()) {
  if (!days.has(mark.date)) days.set(mark.date,[]);
  days.get(mark.date).push(mark);
 }
 const summaries=new Map();
 for (const [date,events] of days) {
  const day={date,minutes:0,pending:false};
  let start=null, pause=null, pausedMinutes=0;
  for (const event of events.sort((a,b)=>a.time.localeCompare(b.time))) {
   const time=minutes(event.time);
   if (event.kind==='entry') {
    if (start!==null) day.pending=true;
    start=time;
    pause=null;
    pausedMinutes=0;
   } else if (event.kind==='break_start' && start!==null && pause===null) {
    pause=time;
   } else if (event.kind==='break_end' && pause!==null) {
    pausedMinutes+=time-pause;
    pause=null;
   } else if (event.kind==='exit' && start!==null && pause===null && time>start) {
    day.minutes+=time-start-pausedMinutes;
    start=null;
   } else {
    day.pending=true;
    start=null;
    pause=null;
   }
  }
  if (start!==null) day.pending=true;
  summaries.set(date,day);
 }
 return summaries;
}


export function remoteExtraGroup(date){
 const type=holidayType(date);
 if(type==='holiday')return 'holiday';
 return !type&&new Date(date+'T12:00:00Z').getUTCDay()===6?'saturday':'ordinary';
}
