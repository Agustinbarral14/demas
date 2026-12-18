import assert from 'node:assert/strict';
import {salaryEstimate,weekdays,serviceYears,SCALES} from '../docs/salary.mjs';
assert.equal(weekdays('2026-09'),22);assert.equal(weekdays('2026-10'),22);assert.equal(weekdays('2024-02'),21);
assert.equal(serviceYears('2020-09-30','2026-09-29'),5);assert.equal(serviceYears('2020-09-30','2026-09-30'),6);
assert.throws(()=>serviceYears('2026-02-30','2026-10-03'));
const params={month:'2026-09',category:1,hireDate:'2020-09-30',today:'2026-10-03',netMinutes:90,saturdayMinutes:120,lateCount:4,earlyCount:3,hasAttendance:true};
const r=salaryEstimate(params);
assert.equal(r.base,1268726.58);assert.equal(r.presentism,317181.65);assert.equal(r.extra,14417.35);assert.equal(r.saturdays,19223.13);assert.equal(r.seniority,89305.62);assert.equal(r.total,1708854.33);
assert.equal(salaryEstimate({...params,lateCount:5}).presentism,0);
assert.equal(salaryEstimate({...params,earlyCount:4}).presentism,0);
assert.equal(salaryEstimate({...params,lateCount:4,earlyCount:3}).eligible,true);
assert.equal(salaryEstimate({...params,netMinutes:-90}).extra,-9611.56);
assert.equal(salaryEstimate({...params,hasAttendance:false}).presentism,0);
assert.equal(salaryEstimate({...params,hasAttendance:false}).extra,0);
assert.equal(salaryEstimate({...params,month:'2026-10'}).scaleMonth,'2026-09');
assert.equal(salaryEstimate({...params,month:'2026-08'}).rate,6300.6);
assert.throws(()=>salaryEstimate({...params,month:'2026-06'}));
assert.throws(()=>salaryEstimate({...params,category:11}));
assert.throws(()=>salaryEstimate({...params,hireDate:'2027-01-01'}));
for(const s of SCALES)for(let c=1;c<=10;c++)assert.ok(s.hourly[c]>0);
console.log('Salary checks passed: weekdays, source month, all categories, presentism thresholds, signed balance, Saturdays, service years and missing attendance.');

assert.equal(salaryEstimate({...params,saturdayMultiplier:2}).saturdays,25630.84);
assert.throws(()=>salaryEstimate({...params,saturdayMultiplier:0}));

const workedHoliday=salaryEstimate({...params,holidayMinutes:90});
assert.equal(workedHoliday.holidays,19223.13);
assert.equal(workedHoliday.total,1728077.46);
assert.equal(workedHoliday.saturdays,r.saturdays);
assert.equal(workedHoliday.extra,r.extra);
assert.equal(salaryEstimate({...params,holidayMinutes:0}).total,r.total);
assert.equal(salaryEstimate({...params,holidayMinutes:90,hasAttendance:false}).holidays,0);
assert.throws(()=>salaryEstimate({...params,holidayMinutes:-1}));

const {portalRemoteMarks,manualRemoteMarks,summarizeRemote}=await import('../docs/remote.mjs');
const remoteEvents=portalRemoteMarks([
 {date:'14/09/2026',time:'18:30',movement:'Salida'},
 {date:'14/09/2026',time:'17:30',movement:'Regreso de pausa'},
 {date:'14/09/2026',time:'17:00',movement:'Salida a almuerzo / pausa'},
 {date:'14/09/2026',time:'16:00',movement:'Entrada'},
 {date:'15/09/2026',time:'08:00',movement:'Entrada'},
 {date:'16/09/2026',time:'18:00',movement:'Salida'}
],params.today);
const remoteDays=summarizeRemote([...remoteEvents,...remoteEvents]);
assert.deepEqual(remoteDays.get('2026-09-14'),{date:'2026-09-14',minutes:120,pending:false});
assert.equal(remoteDays.get('2026-09-15').minutes,0);
assert.equal(remoteDays.get('2026-09-15').pending,true);
assert.equal(remoteDays.get('2026-09-16').pending,true);
assert.equal(summarizeRemote(manualRemoteMarks('2026-09-14','17:00','18:30',params.today)).get('2026-09-14').minutes,90);
assert.throws(()=>manualRemoteMarks('2026-09-14','18:00','17:00',params.today));
const onlyRemote=salaryEstimate({...params,remoteMinutes:120,hasAttendance:false});
assert.equal(onlyRemote.remote,19223.13);
assert.equal(onlyRemote.presentism,0);
assert.equal(Math.round(onlyRemote.total*100)-Math.round(salaryEstimate({...params,hasAttendance:false}).total*100),1922313);

const bothOnHoliday=salaryEstimate({...params,holidayMinutes:120,remoteHolidayMinutes:60,remoteMinutes:60});
assert.equal(bothOnHoliday.holidays,25630.84);
assert.equal(bothOnHoliday.remoteHolidays,12815.42);
assert.equal(bothOnHoliday.remote,9611.57);
assert.equal(bothOnHoliday.total,1756912.15);
assert.equal(salaryEstimate({...params,hasAttendance:false,remoteHolidayMinutes:60}).remoteHolidays,12815.42);

// Las extras de un día no laborable conservan el recargo aunque haya descuentos ordinarios.
const paidNonworking=salaryEstimate({...params,netMinutes:-30,nonworkingMinutes:30});
assert.equal(paidNonworking.lenoxExtraMinutes,30);
assert.equal(paidNonworking.ordinaryExtras,4805.78);
assert.equal(paidNonworking.deductedMinutes,60);
assert.equal(paidNonworking.deduction,-6407.71);
assert.equal(bothOnHoliday.holidayPay,38446.26);

const groupedExtras=salaryEstimate({...params,netMinutes:60,remoteMinutes:60,saturdayMinutes:120,saturdayMultiplier:2});
assert.equal(groupedExtras.paidExtraMinutes,240);
assert.equal(groupedExtras.paidSaturdayMinutes,120);
assert.equal(groupedExtras.extraPay,44853.97);
assert.equal(groupedExtras.saturdays,25630.84);
assert.equal(salaryEstimate({...params,hasAttendance:false,saturdayMinutes:120,remoteMinutes:60}).paidExtraMinutes,60);

const actualTime=salaryEstimate({...params,netMinutes:1632,saturdayMinutes:0,holidayMinutes:322});
assert.equal(actualTime.paidExtraMinutes,1632);
assert.equal(actualTime.extraPay,261434.57);
assert.equal(actualTime.paidHolidayMinutes,322);
assert.equal(actualTime.holidayPay,68776.09);

const shortShifts=salaryEstimate({...params,netMinutes:0,saturdayMinutes:0,remoteMinutes:30,remoteHolidayMinutes:29});
assert.equal(shortShifts.paidExtraMinutes,30);
assert.equal(shortShifts.extraPay,4805.78);
assert.equal(shortShifts.paidHolidayMinutes,29);
assert.equal(shortShifts.holidayPay,6194.12);

const mixed=salaryEstimate({...params,netMinutes:90,saturdayMinutes:90,saturdayMultiplier:2,remoteMinutes:30,remoteHolidayMinutes:330});
assert.equal(mixed.paidExtraMinutes,210);
assert.equal(mixed.extraPay,38446.26);
assert.equal(mixed.paidHolidayMinutes,330);
assert.equal(mixed.holidayPay,70484.81);

const joinedSaturday=salaryEstimate({...params,netMinutes:0,saturdayMinutes:60,remoteSaturdayMinutes:60,saturdayMultiplier:2});
assert.equal(joinedSaturday.paidSaturdayMinutes,120);
assert.equal(joinedSaturday.paidExtraMinutes,120);
assert.equal(joinedSaturday.extraPay,25630.84);
assert.equal(salaryEstimate({...params,netMinutes:0,saturdayMinutes:60,remoteSaturdayMinutes:60,saturdayMultiplier:2,hasAttendance:false}).extraPay,12815.42);
const {remoteExtraGroup}=await import('../docs/remote.mjs');
assert.equal(remoteExtraGroup('2026-12-12'),'saturday');
assert.equal(remoteExtraGroup('2026-06-20'),'holiday');
assert.equal(remoteExtraGroup('2026-12-24'),'ordinary');
