/* Local BoursoBank deferred-card text reader. No document leaves the device. */
const amountPattern = '[+-]?(?:\\d{1,3}(?:[. \\u00a0\\u202f]\\d{3})+|\\d+),\\d{2}-?';
function cents(s) {
  const clean=s.replace(/[.\s\u00a0\u202f]/g,'').replace(',','.');
  const n=clean.endsWith('-')?-Number(clean.slice(0,-1)):Number(clean);
  if(!Number.isFinite(n)||!Number.isSafeInteger(Math.round(n*100)))throw Error('Montant invalide');
  return Math.round(n*100);
}
function date(s) {
  const m=s.match(/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/);
  if(!m)throw Error('Date invalide');
  const iso=(m[3].length===2?'20':'')+m[3]+'-'+m[2]+'-'+m[1];
  const d=new Date(iso+'T00:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==iso)throw Error('Date invalide');
  return iso;
}
export function parseStatement(pages) {
  const rows=[];let meta=null,settlement=null;
  for(let i=0;i<pages.length;i++){
    const lines=pages[i],header=lines.find(l=>/\bdu \d{2}\/\d{2}\/\d{4} au \d{2}\/\d{2}\/\d{4}\b/i.test(l));
    const h=header?.match(/(\d{4})\*{4,}(\d{4})\s+du (\d{2}\/\d{2}\/\d{4}) au (\d{2}\/\d{2}\/\d{4})\s+(\d+)\s*\/\s*(\d+)\s*$/i);
    if(!h||+h[5]!==i+1||+h[6]!==pages.length)throw Error('En-tête BoursoBank ou pagination non reconnu');
    const pageMeta={card:h[2],start:date(h[3]),end:date(h[4])};
    if(meta&&JSON.stringify(meta)!==JSON.stringify(pageMeta))throw Error('Plusieurs relevés dans le même PDF : séparez-les');
    meta=pageMeta;
    for(const l of lines){
      const total=l.match(new RegExp('^A VOTRE (DEBIT|CR[EÉ]DIT) LE (\\d{2}/\\d{2}/\\d{4})\\s+('+amountPattern+')$','i'));
      if(total){if(settlement)throw Error('Plusieurs totaux de relevé');settlement={date:date(total[2]),total:(/^d/i.test(total[1])?1:-1)*Math.abs(cents(total[3]))};continue}
      const row=l.match(new RegExp('^(\\d{2}/\\d{2}/\\d{4})\\s+(CARTE\\s+(\\d{2}/\\d{2}/\\d{2,4})\\s+.+?)\\s+('+amountPattern+')$','i'));
      if(row){const amount=-cents(row[4]);if(!amount)throw Error('Opération à montant nul');rows.push({bookingDate:date(row[1]),purchaseDate:date(row[3]),label:row[2],amount})}
      else if(/^\d{2}\/\d{2}\/\d{4}\s+CARTE\b/i.test(l))throw Error('Une opération de carte est illisible');
    }
  }
  if(!meta||!settlement||!rows.length)throw Error('Relevé de carte incomplet ou non reconnu');
  if(rows.reduce((s,r)=>s-r.amount,0)!==settlement.total)throw Error('Écart entre les opérations et le total du relevé : aucun import');
  return {...meta,...settlement,rows};
}
export function textLines(items) {
  const groups=[];
  for(const item of items){
    if(!item.str?.trim()||!item.transform)continue;
    const x=item.transform[4],y=item.transform[5];
    let group=groups.find(g=>Math.abs(g.y-y)<1.5);
    if(!group){group={y,parts:[]};groups.push(group)}
    group.parts.push({x,str:item.str.trim()});
  }
  return groups.sort((a,b)=>b.y-a.y).map(g=>g.parts.sort((a,b)=>a.x-b.x).map(p=>p.str).join(' ').replace(/\s+/g,' ').trim());
}
export async function readCardPDF(buffer) {
  const pdfjs=await import('./vendor/pdf.min.js');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.js',import.meta.url).href;
  const task=pdfjs.getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useSystemFonts:true,disableFontFace:true,useWasm:false});
  try{
    const doc=await task.promise;
    if(doc.numPages>100)throw Error('PDF supérieur à 100 pages');
    const pages=[];
    for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i);pages.push(textLines((await p.getTextContent()).items));p.cleanup()}
    return parseStatement(pages);
  }finally{await task.destroy()}
}
