import assert from 'node:assert/strict';
import {mergeCorrections,monthCalculation,paymentBalance,applyPayAdjustments} from '../docs/adjustments.mjs';
import {monthDays} from '../docs/calendar.mjs';
import {exportRows,makeXlsx} from '../docs/export.mjs';
import {salaryEstimate} from '../docs/salary.mjs';
const now=new Date(2026,9,5,20),marks=[{date:'2026-09-01',first:'10:00',last:'17:00'},{date:'2026-09-05',first:'08:00',last:'12:00'}];
const fix={'2026-09-01':{first:'08:30',last:'18:30'},'2026-09-02':{first:'08:00',last:'19:00'}};
let result=monthCalculation(marks,fix,'2026-09',540,1080,null,now);
assert.equal(result.totals.extra,180);assert.equal(result.totals.net,180);assert.equal(result.totals.late,0);assert.equal(result.totals.early,0);assert.equal(result.saturday.minutes,240);assert.equal(result.rows[0].manual,true);
const before=monthCalculation(marks,{},'2026-09',540,1080,null,now);assert.equal(before.totals.net,-120);
result=monthCalculation(marks,fix,'2026-09',540,1080,90,now);assert.equal(result.totals.extra,90);assert.equal(result.totals.net,90);assert.equal(result.totals.adjustment,-90);assert.equal(result.saturday.minutes,240);
const month=monthDays('2026-09',result.rows);assert.equal(month.length,30);assert.equal(exportRows(month).length,30);assert.equal(exportRows(month)[29][8],'Sin fichajes');assert.equal(exportRows(month)[29][6],0);assert.equal(exportRows(month)[0][8],'Corregido manualmente');
const xlsx=makeXlsx(month,{...result.totals,saturday:result.saturday.minutes});const text=new TextDecoder().decode(xlsx);assert.match(text,/sheet2.xml/);assert.match(text,/Ajuste manual del mes/);assert.match(text,/A9:O39/);
const salary=salaryEstimate({month:'2026-09',category:1,hireDate:'2020-01-01',netMinutes:result.totals.net,saturdayMinutes:result.saturday.minutes,hasAttendance:true,today:'2026-10-05'});assert.equal(salary.extra,Math.round(1.5*6407.71*1.5*100)/100);assert.equal(paymentBalance(salary.total,500000),Math.round((salary.total-500000)*100)/100);
assert.equal(mergeCorrections(marks,{'2026-09-01':{first:'',last:''}}).length,1);
assert.throws(()=>mergeCorrections(marks,{'2026-09-01':{first:'19:00',last:'08:00'}}));assert.throws(()=>mergeCorrections(marks,{'2026-09-01':{first:'',last:'18:00'}}));assert.throws(()=>monthCalculation(marks,{},'2026-09',540,1080,-1,now));assert.throws(()=>paymentBalance(1000,-1));
assert.equal(monthDays('2028-02',[]).length,29);assert.equal(monthDays('2026-10',[]).length,31);
console.log('Correcciones, descuentos, sábados, sueldo, pagos, validación y Excel: OK');

const special = monthCalculation([
 {date:'2026-06-15',first:'08:00',last:''},
 {date:'2026-06-20',first:'09:00',last:'13:00'},
],{},'2026-06',540,1080,null,now);
assert.deepEqual(special.holiday,{minutes:240,days:2,pending:1});
assert.equal(special.saturday.minutes,0);
assert.equal(special.totals.net,0);
assert.equal(exportRows(special.rows)[1].at(-1),240);

for (const [first,last,before,after] of [
 ['09:00','13:00',0,0],
 ['09:15','12:45',0,0],
 ['08:40','13:15',20,15],
 ['07:00','08:00',60,0],
 ['14:00','15:00',0,60],
 ['08:00','',0,0],
]) {
 const result=monthCalculation([{date:'2026-07-10',first,last}],{},'2026-07',600,1020,null,now);
 assert.equal(result.totals.before,before);
 assert.equal(result.totals.after,after);
 assert.equal(result.totals.net,before+after);
 assert.equal(result.totals.late,0);
 assert.equal(result.totals.early,0);
}
const july=monthDays('2026-07',[]);
assert.equal(july[9].dayType,'nonworking');
assert.equal(july[9].hasMarks,false);
const easter=monthDays('2026-04',[]);
assert.equal(easter[1].dayType,'holiday');
assert.equal(monthDays('2025-04',[])[16].dayType,'nonworking');
assert.equal(monthDays('2026-09',[])[20].dayType,null);

const yearEnd = monthCalculation([
 {date:'2026-12-24',first:'08:50',last:'13:20'},
 {date:'2026-12-25',first:'09:00',last:'13:00'},
 {date:'2026-12-31',first:'09:00',last:'13:00'},
],{},'2026-12',540,1080,null,new Date(2027,0,2));
assert.deepEqual(yearEnd.rows.map(({dayType})=>dayType),['nonworking','holiday','nonworking']);
assert.equal(yearEnd.totals.net,30);
assert.equal(yearEnd.totals.late,0);
assert.equal(yearEnd.totals.early,0);
assert.equal(yearEnd.holiday.minutes,240);
assert.equal(monthDays('2027-12',[])[23].dayType,'nonworking');
assert.equal(monthDays('2027-12',[])[30].dayType,'nonworking');

const additional={id:'a',kind:'additional',label:'Bono',cents:205025};
const installment={id:'b',kind:'installment',label:'Cuota 1',cents:100010};
assert.deepEqual(applyPayAdjustments(200000.05,[additional,installment]),
 {additions:2050.25,installments:1000.10,total:201050.20});
assert.throws(()=>applyPayAdjustments(100,[{...installment,cents:-1}]));
