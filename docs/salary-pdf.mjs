// Generación local de un PDF de una página con texto seleccionable.
const asciiPunctuation = new Map([['−','-'],['–','-'],['—','-'],['’',"'"],['“','"'],['”','"'],['€','\x80']]);
function pdfText(value) {
 return [...String(value).normalize('NFC')].map(character=>{
  const symbol=asciiPunctuation.get(character)||character;
  const code=symbol.charCodeAt(0);
  if(code<32||code>255)return '?';
  if(code>126)return '\\'+code.toString(8).padStart(3,'0');
  return /[()\\]/.test(symbol)?'\\'+symbol:symbol;
 }).join('');
}

function wrap(value,maxLength) {
 const lines=[];
 let line='';
 for (const word of String(value).trim().split(/\s+/).filter(Boolean)) {
  if(line && line.length+word.length+1>maxLength){lines.push(line);line=''}
  line+=(line?' ':'')+word;
 }
 if(line)lines.push(line);
 return lines;
}

export function makeSalaryPdf({name,metadata,entries,total,notes}){
 const commands=[];
 const ink='0.10 0.18 0.16',green='0.09 0.30 0.25',muted='0.27 0.35 0.32',pale='0.92 0.96 0.94';
 const text=(x,y,value,size=11,bold=false,color=ink)=>commands.push(
  `BT /${bold?'F2':'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${pdfText(value)}) Tj ET`);
 const rect=(x,y,width,height,color)=>commands.push(`${color} rg ${x} ${y} ${width} ${height} re f`);

 text(42,790,'DEMÁS',10,true,green);
 text(42,757,'Resumen de haberes',24,true);
 let y=730;
 for(const line of wrap(name,70)){text(42,y,line,12,true);y-=16}
 y-=12;

 const columns=3, width=170;
 for(let i=0;i<metadata.length;i++){
  const [label,value]=metadata[i],x=42+(i%columns)*width;
  const top=y-Math.floor(i/columns)*43;
  rect(x,top-34,width-5,38,pale);
  text(x+8,top-9,label,9,false,muted);
  text(x+8,top-25,value,11,true);
 }
 y-=Math.ceil(metadata.length/columns)*43+12;
 rect(42,y-20,511,24,green);
 text(50,y-11,'Concepto',10,true,'1 1 1');
 text(361,y-11,'Unidades',10,true,'1 1 1');
 text(451,y-11,'Haberes',10,true,'1 1 1');
 y-=22;

 for(const [i,[label,detail,units,value]] of entries.entries()){
  const lines=wrap(detail,57);
  const height=27+lines.length*12;
  if(i%2===0)rect(42,y-height,511,height,pale);
  text(50,y-15,label,11,true);
  text(361,y-15,units,10);
  text(451,y-15,value,10,true);
  lines.forEach((line,index)=>text(50,y-29-index*12,line,9,false,muted));
  y-=height;
 }
 rect(42,y-28,511,28,green);
 text(50,y-18,'Total estimado',12,true,'1 1 1');
 text(451,y-18,total,11,true,'1 1 1');
 y-=48;
 for(const line of wrap(notes,96)){text(42,y,line,9,false,muted);y-=13}

 const stream=commands.join('\n')+'\n';
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
 ];
 let pdf='%PDF-1.4\n';
 const offsets=objects.map((body,index)=>{
  const offset=pdf.length;
  pdf+=`${index+1} 0 obj\n${body}\nendobj\n`;
  return offset;
 });
 const xref=pdf.length;
 pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
 for(const offset of offsets)pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
 pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return new TextEncoder().encode(pdf);
}
