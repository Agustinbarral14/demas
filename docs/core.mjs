import {holidayType,NONWORKING_START,NONWORKING_END} from './holidays.mjs?v=0.6.5';
export const monthNames=['','Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
export function validMonth(s){return typeof s==='string'&&/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(s)}
export function minutes(s){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))throw Error('Usá horarios entre 00:00 y 23:59.');const [h,m]=s.split(':').map(Number);return h*60+m}
export function localDate(now=new Date()){return `${now.getFullYear().toString().padStart(4,'0')}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`}
export function normalizeDate(raw){let value=raw.trim();if(/^\d{2}\/\d{2}\/\d{4}$/.test(value)){const [d,m,y]=value.split('/');value=`${y}-${m}-${d}`}if(!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value))throw Error('La fecha debe ser AAAA-MM-DD o DD/MM/AAAA.');const [y,m,d]=value.split('-').map(Number);const date=new Date(0);date.setUTCFullYear(y,m-1,d);if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)throw Error('Hay una fecha inexistente.');return value}
export function parseMarks(text,today=localDate()){
 if(text.length>1000000)throw Error('El archivo supera el tamaño admitido (1 MB de texto).');
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!lines.length)throw Error('Agregá al menos una línea de marcaciones.');if(lines.length>10001)throw Error('Podés cargar hasta 10.000 días por vez.');const records=[],seen=new Set();
 for(let i=0;i<lines.length;i++){if(i===0&&/^fecha[;,\t]/i.test(lines[i]))continue;try{const cells=lines[i].split(/[;,\t]/).map(s=>s.trim().replace(/^"(.*)"$/,'$1'));if(cells.length!==3)throw Error('Cada línea debe tener fecha, entrada y salida.');const [raw,first,last]=cells;const date=normalizeDate(raw);minutes(first);if(last)minutes(last);if(date>today)throw Error('No se admiten fichajes de fechas futuras.');if(last&&minutes(last)<minutes(first))throw Error('La salida debe ser posterior a la entrada; esta versión no admite turnos que cruzan medianoche.');if(seen.has(date))throw Error('La fecha está repetida: dejá una sola línea con el primer y último fichaje.');seen.add(date);records.push({date,first,last})}catch(e){throw Error(`Línea ${i+1}: ${e.message}`)}}
 if(!records.length)throw Error('Agregá marcaciones debajo del encabezado.');return records.sort((a,b)=>a.date.localeCompare(b.date));
}
export function calculate(records,from,to,start,end,now=new Date()){
 if(!validMonth(from)||!validMonth(to)||from>to)throw Error('El rango de meses es inválido.');if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('La salida debe ser posterior a la entrada.');
 const today=localDate(now),clock=now.getHours()*60+now.getMinutes();const rows=records.filter(r=>r.date.slice(0,7)>=from&&r.date.slice(0,7)<=to&&r.date<=today).map(r=>{const ongoing=r.date===today,incomplete=!r.last,first=minutes(r.first),last=incomplete?null:minutes(r.last);const pending=ongoing||incomplete;const futureClock=ongoing&&(first>clock||(last!==null&&last>clock));return {...r,ongoing,incomplete,pending:pending||futureClock,before:futureClock?0:Math.max(0,(ongoing?Math.min(start,clock):start)-first),after:futureClock||last===null?0:Math.max(0,last-end),late:futureClock?0:Math.max(0,first-start),early:pending||futureClock?0:Math.max(0,end-last)}});
 for (const row of rows) {
  row.dayType = holidayType(row.date);
  row.saturday = !row.dayType && new Date(row.date+'T12:00:00Z').getUTCDay() === 6;
  if (!row.dayType && !row.saturday) continue;

  const first = minutes(row.first), last = row.last ? minutes(row.last) : null;
  const verifiedTime = !row.ongoing || (first <= clock && (last === null || last <= clock));
  const markedMinutes = last !== null && verifiedTime ? last - first : 0;
  row.before = row.after = row.late = row.early = 0;
  if (row.saturday) row.saturdayMinutes = markedMinutes;
  if (row.dayType === 'holiday') row.holidayMinutes = markedMinutes;
  if (row.dayType === 'nonworking' && verifiedTime) {
   row.before = last === null ? 0 : Math.max(0, Math.min(last, NONWORKING_START) - first);
   row.after = last === null ? 0 : Math.max(0, last - Math.max(first, NONWORKING_END));
  }
 }
 const summarize = (selected, key) => ({
  minutes:selected.reduce((total,row)=>total+row[key],0),
  days:selected.length,
  pending:selected.filter(row=>row.pending).length
 });
 const saturday = summarize(rows.filter(row=>row.saturday),'saturdayMinutes');
 const holiday = summarize(rows.filter(row=>row.dayType==='holiday'),'holidayMinutes');
 const totals=rows.reduce((a,r)=>{for(const k of ['before','after','late','early'])a[k]+=r[k];return a},{before:0,after:0,late:0,early:0});return {rows,saturday,holiday,totals:{...totals,extra:totals.before+totals.after,net:totals.before+totals.after-totals.late-totals.early}};
}
export function automaticSyncDue(now,lastAttempt=0){
 const hour=now.getHours();return ((hour>=7&&hour<9)||(hour>=18&&hour<20))&&now.getTime()-lastAttempt>=15*60*1000;
}
