import {remoteExtraGroup} from './remote.mjs?v=0.6.12';
// Exportación local: no usa servicios externos ni transmite los fichajes.
export const exportHeaders=['Fecha','Primer fichaje','Último fichaje','Extras (min)','Tardanza (min)','Salida anticipada (min)','Saldo (min)','Sábado (min)','Estado','Feriado (min)'];
export function exportRows(rows){return rows.map(r=>[r.date,r.first||'',r.last||'',r.before+r.after,r.late,r.early,r.before+r.after-r.late-r.early,r.saturday?r.saturdayMinutes:0,r.hasMarks===false?'Sin fichajes':r.manual?'Corregido manualmente':r.incomplete?'Sin salida':r.pending?'Provisional':'Registrado',r.holidayMinutes||0])}
const displayDate=s=>s.split('-').reverse().join('/');
export function makeCsv(rows){
 const quote=v=>'"'+String(v).replaceAll('"','""')+'"';
 const values=exportRows(rows).map(row=>[displayDate(row[0]),...row.slice(1)]);
 // Excel reconoce el separador sin depender de la configuración regional.
 return '\uFEFFsep=;\r\n'+[exportHeaders,...values].map(row=>row.map(quote).join(';')).join('\r\n');
}
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const encoder=new TextEncoder();
function crc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0}
function zip(files){
 const parts=[],central=[];let offset=0,size=0;
 const header=n=>{const bytes=new Uint8Array(n);return [bytes,new DataView(bytes.buffer)]};
 for(const [name,content]of Object.entries(files)){
  const filename=encoder.encode(name),data=encoder.encode(content),crc=crc32(data);const [local,v]=header(30);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,filename.length,true);
  parts.push(local,filename,data);const [directory,d]=header(46);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,33,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,filename.length,true);d.setUint32(42,offset,true);central.push(directory,filename);size+=46+filename.length;offset+=30+filename.length+data.length;
 }
 const [end,v]=header(22);v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length/2,true);v.setUint16(10,central.length/2,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
 const all=[...parts,...central,end],result=new Uint8Array(offset+size+22);let position=0;for(const part of all){result.set(part,position);position+=part.length}return result;
}
const sheetNs='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNs='http://schemas.openxmlformats.org/package/2006/relationships';
const relation=(target,type,id='rId1')=>`<Relationship Id="${id}" Type="${officeNs}/${type}" Target="${target}"/>`;
const relationships=entries=>`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${packageNs}">${entries}</Relationships>`;
const column=index=>String.fromCharCode(65+index);
const stringCell=(address,value,style)=>`<c r="${address}" s="${style}" t="inlineStr"><is><t>${xml(value)}</t></is></c>`;
const numberCell=(address,value,style=3)=>`<c r="${address}" s="${style}"><v>${value}</v></c>`;
const timeLabel=n=>`${n<0?'−':''}${Math.floor(Math.abs(n)/60)}:${String(Math.abs(n)%60).padStart(2,'0')}`;
const excelDate=date=>(Date.parse(date+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000;
const ordinary=row=>remoteExtraGroup(row.date)==='ordinary'?row.remoteMinutes||0:0;
const remoteHoliday=row=>remoteExtraGroup(row.date)==='holiday'?row.remoteMinutes||0:0;
const remoteSaturday=row=>remoteExtraGroup(row.date)==='saturday'?row.remoteMinutes||0:0;

function dailyReport(row){
 const day=new Date(row.date+'T12:00:00Z').getUTCDay();
 const type=row.dayType==='holiday'?'Feriado nacional':row.dayType==='nonworking'?'No laborable':day===6?'Sábado':day===0?'Domingo':'Laboral';
 const notes=[];
 if(row.hasMarks===false&&!row.remoteMinutes&&!row.remotePending)notes.push('Sin fichajes');
 if(row.manual)notes.push('Lenox corregido');
 if(row.incomplete)notes.push('Lenox sin salida');
 else if(row.pending)notes.push('Lenox provisional');
 if(row.remotePending)notes.push('Remoto pendiente');
 if(remoteSaturday(row))notes.push('Sábado remoto: '+timeLabel(remoteSaturday(row)));
 return [
  excelDate(row.date),type,row.first||'','','',row.last||'',row.before+row.after,ordinary(row),
  row.late,row.early,(row.saturdayMinutes||0)+remoteSaturday(row),row.holidayMinutes||0,remoteHoliday(row),
  (row.holidayMinutes||0)+remoteHoliday(row),notes.join(' · ')
 ];
}

export function makeXlsx(rows,summary=null,accountName=''){
 const name=typeof accountName==='string'?accountName.trim():'';
 const month=summary?.month||rows[0]?.date.slice(0,7)||'';
 const headers=['Fecha','Tipo de jornada','Entrada','Inicio descanso','Fin descanso','Salida','Extras presenciales (min)','Extras remotas (min)','Tardanza (min)','Salida anticipada (min)','Sábado (min)','Feriado presencial (min)','Feriado remoto (min)','Total feriado (min)','Observaciones'];
 const headerRow=9,ref=`A${headerRow}:O${headerRow+rows.length}`;
 const body=rows.map((r,index)=>{
  const row=headerRow+index+1;
  const cells=dailyReport(r).map((value,col)=>{
   const address=column(col)+row;
   return typeof value==='number'?numberCell(address,value,col===0?2:3):stringCell(address,value,6);
  });
  return `<row r="${row}" ht="28" customHeight="1">${cells.join('')}</row>`;
 }).join('');
 const ordinaryRemote=rows.reduce((n,r)=>n+ordinary(r),0),holidayRemote=rows.reduce((n,r)=>n+remoteHoliday(r),0);
 const totals=summary||{extra:0,late:0,early:0,net:0,saturday:0,holiday:0};
 const saturdayRemote=rows.reduce((n,r)=>n+remoteSaturday(r),0);
 const saturday=(totals.saturday||0)+saturdayRemote;
 const groupedExtras=(totals.extra||0)+saturday+ordinaryRemote,groupedHolidays=(totals.holiday||0)+holidayRemote;
 const tiles=[
  ['Horas extra sin descuentos',timeLabel(groupedExtras)],['Extras presenciales con sábados',timeLabel((totals.extra||0)+(totals.saturday||0))],
  ['Extras remotas con sábados',timeLabel(ordinaryRemote+saturdayRemote)],['Saldo de extras',timeLabel((totals.net||0)+ordinaryRemote+saturday)],
  ['Horas de feriado nacional',timeLabel(groupedHolidays)],['Feriado presencial',timeLabel(totals.holiday||0)],
  ['Feriado remoto',timeLabel(holidayRemote)],['Incluidas · sábado',timeLabel(saturday)]
 ];
 const tileColumns=['A','E','I','M'],tileEnds=['D','H','L','O'];
 const merged=['A1:O1','A2:O2','A3:O3','A8:O8'];
 const tileRows=[4,6].map((first,group)=>{
  const part=tiles.slice(group*4,group*4+4);
  for (let i=0;i<part.length;i++) merged.push(`${tileColumns[i]}${first}:${tileEnds[i]}${first}`,`${tileColumns[i]}${first+1}:${tileEnds[i]}${first+1}`);
  return [0,1].map(i=>`<row r="${first+i}" ht="20" customHeight="1">${part.map((tile,k)=>stringCell(tileColumns[k]+(first+i),tile[i],5)).join('')}</row>`).join('');
 }).join('');
 const intro=`<row r="1" ht="25" customHeight="1">${stringCell('A1','DeMás · Resumen mensual',1)}</row>
 <row r="2" ht="21" customHeight="1">${stringCell('A2',[name||'Nombre no disponible',month].filter(Boolean).join(' · '),5)}</row>
 <row r="3" ht="21" customHeight="1">${stringCell('A3','Lenox entrega el primer y último fichaje. Los descansos intermedios quedan sin datos.',6)}</row>
 ${tileRows}<row r="8" ht="22" customHeight="1">${stringCell('A8','Detalle por día',1)}</row>`;
 const types=`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/></Types>`;
 const styles=`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/><color rgb="FF202D2B"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF163C32"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF3EE"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD4DED8"/></left><right style="thin"><color rgb="FFD4DED8"/></right><top style="thin"><color rgb="FFD4DED8"/></top><bottom style="thin"><color rgb="FFD4DED8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
 const widths=[13,18,10,13,13,10,13,13,13,14,12,13,13,13,29];
 const cols=widths.map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('');
 const files={
  '[Content_Types].xml':types,
  '_rels/.rels':relationships(relation('xl/workbook.xml','officeDocument')),
  'xl/workbook.xml':`<workbook xmlns="${sheetNs}" xmlns:r="${officeNs}"><sheets><sheet name="Fichajes" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':relationships(relation('worksheets/sheet1.xml','worksheet')+relation('styles.xml','styles','rId2')),
  'xl/styles.xml':styles,
  'xl/worksheets/sheet1.xml':`<worksheet xmlns="${sheetNs}" xmlns:r="${officeNs}"><dimension ref="A1:O${headerRow+rows.length}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow+1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${intro}<row r="${headerRow}" ht="35" customHeight="1">${headers.map((label,i)=>stringCell(column(i)+headerRow,label,1)).join('')}</row>${body}</sheetData><mergeCells count="${merged.length}">${merged.map(range=>`<mergeCell ref="${range}"/>`).join('')}</mergeCells><tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`,
  'xl/worksheets/_rels/sheet1.xml.rels':relationships(relation('../tables/table1.xml','table')),
  'xl/tables/table1.xml':`<table xmlns="${sheetNs}" id="1" name="Fichajes" displayName="Fichajes" ref="${ref}" totalsRowShown="0"><autoFilter ref="${ref}"/><tableColumns count="${headers.length}">${headers.map((label,i)=>`<tableColumn id="${i+1}" name="${xml(label)}"/>`).join('')}</tableColumns><tableStyleInfo name="TableStyleMedium4" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`
 };
 if(summary){
  const entries=[
   ['Extras presenciales según fichajes',summary.calculatedExtra],['Ajuste manual del mes',summary.adjustment],
   ['Extras presenciales sin sábados',summary.extra],['Extras remotas',ordinaryRemote],['Total extras con sábados',groupedExtras],
   ['Tardanzas',summary.late],['Salidas anticipadas',summary.early],['Saldo de horas',summary.net+ordinaryRemote+saturday],
   ['Horas de sábado incluidas',saturday],['De sábado remoto',saturdayRemote],['Horas de feriado presencial',summary.holiday],['Horas de feriado remoto',holidayRemote],['Total horas de feriados',groupedHolidays]
  ];
  files['[Content_Types].xml']=files['[Content_Types].xml'].replace('</Types>','<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  files['xl/workbook.xml']=files['xl/workbook.xml'].replace('</sheets>','<sheet name="Resumen" sheetId="2" r:id="rId3"/></sheets>');
  files['xl/_rels/workbook.xml.rels']=relationships(relation('worksheets/sheet1.xml','worksheet')+relation('styles.xml','styles','rId2')+relation('worksheets/sheet2.xml','worksheet','rId3'));
  files['xl/worksheets/sheet2.xml']=`<worksheet xmlns="${sheetNs}"><cols><col min="1" max="1" width="42" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/></cols><sheetData><row r="1">${stringCell('A1','Concepto',1)}${stringCell('B1','Minutos',1)}</row>${entries.map(([label,value],i)=>`<row r="${i+2}">${stringCell('A'+(i+2),label,6)}${numberCell('B'+(i+2),Number(value)||0)}</row>`).join('')}</sheetData></worksheet>`;
 }
 return zip(files);
}
