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
  const rows=[];let meta=null;const settlements=[];
  for(let i=0;i<pages.length;i++){
    const lines=pages[i],header=lines.find(l=>/\bdu \d{2}\/\d{2}\/\d{4} au \d{2}\/\d{2}\/\d{4}\b/i.test(l));
    const h=header?.match(/(\d{4})\*{4,}(\d{4})\s+du (\d{2}\/\d{2}\/\d{4}) au (\d{2}\/\d{2}\/\d{4})\s+(\d+)\s*\/\s*(\d+)\s*$/i);
    if(!h||+h[5]!==i+1||+h[6]!==pages.length)throw Error('En-tête BoursoBank ou pagination non reconnu');
    const pageMeta={card:h[2],start:date(h[3]),end:date(h[4])};
    if(meta&&JSON.stringify(meta)!==JSON.stringify(pageMeta))throw Error('Plusieurs relevés dans le même PDF : séparez-les');
    meta=pageMeta;
    for(const l of lines){
      const total=l.match(new RegExp('^A VOTRE (DEBIT|CR[EÉ]DIT) LE (\\d{2}/\\d{2}/\\d{4})\\s+('+amountPattern+')$','i'));
      if(total){const side=/^d/i.test(total[1])?'debit':'credit';if(settlements.some(s=>s.side===side))throw Error('Plusieurs totaux pour le même sens du relevé');const value=Math.abs(cents(total[3]));settlements.push({side,date:date(total[2]),total:side==='debit'?value:-value});continue}
      const row=l.includes(' | ')?l.match(new RegExp('^(\\d{2}/\\d{2}/\\d{4})\\s+((?:CARTE|AVOIR|ANNUL\\s+CARTE)\\s+(\\d{2}/\\d{2}/\\d{2,4})\\s+.+?) \\| ('+amountPattern+')$','i')):l.match(new RegExp('^(\\d{2}/\\d{2}/\\d{4})\\s+((?:CARTE|AVOIR|ANNUL\\s+CARTE)\\s+(\\d{2}/\\d{2}/\\d{2,4})\\s+.+?)\\s+('+amountPattern+')$','i'));
      if(row){const amount=/^(?:AVOIR|ANNUL\s+CARTE)\b/i.test(row[2])?Math.abs(cents(row[4])):-cents(row[4]);if(!amount)throw Error('Opération à montant nul');rows.push({bookingDate:date(row[1]),purchaseDate:date(row[3]),label:row[2],amount})}
      else if(/^\d{2}\/\d{2}\/\d{4}\s+(?:CARTE|AVOIR|ANNUL\s+CARTE)\b/i.test(l))throw Error('Une opération de carte est illisible');
    }
  }
  if(!meta||!settlements.length||!rows.length)throw Error('Relevé de carte incomplet ou non reconnu');
  // Both gross totals must balance independently, never merely the net.
  const debit=rows.reduce((s,r)=>s+Math.max(0,-r.amount),0),credit=rows.reduce((s,r)=>s+Math.max(0,r.amount),0);
  if(debit!==(settlements.find(s=>s.side==='debit')?.total||0)||credit!==-(settlements.find(s=>s.side==='credit')?.total||0))throw Error('Écart entre les opérations et le total du relevé : aucun import');
  const parts=settlements.filter(s=>s.total!==0).map(s=>({...s,rows:rows.filter(r=>s.side==='debit'?r.amount<0:r.amount>0)}));
  return {...meta,date:parts[0].date,total:debit-credit,debit,credit,settlements:parts,rows};
}
function groupsOf(items) {
  const groups=[];
  for(const item of items){
    if(!item.str?.trim()||!item.transform)continue;
    const x=item.transform[4],y=item.transform[5];
    let group=groups.find(g=>Math.abs(g.y-y)<1.5);
    if(!group){group={y,parts:[]};groups.push(group)}
    group.parts.push({x,right:x+(item.width||0),str:item.str.trim()});
  }
  return groups.sort((a,b)=>b.y-a.y).map(g=>({...g,parts:g.parts.sort((a,b)=>a.x-b.x)}));
}
const joined=g=>g.parts.map(p=>p.str).join(' ').replace(/\s+/g,' ').trim();
export function textLines(items){return groupsOf(items).map(g=>{const line=joined(g),last=g.parts.at(-1);if(/^\d{2}\/\d{2}\/\d{4} (?:CARTE|AVOIR|ANNUL\s+CARTE) /i.test(line)&&g.parts.length>1&&new RegExp('^'+amountPattern+'$').test(last.str))return joined({parts:g.parts.slice(0,-1)})+' | '+last.str;return line})}
export function parseCreditMutuel(pages){
 const rows=[];let account=null,opening=null,closing=null,totals=null;
 const money=new RegExp('^'+amountPattern+'$');
 const dateRE=/^\d{2}\/\d{2}\/\d{4}$/;
 for(let i=0;i<pages.length;i++){
  const groups=groupsOf(pages[i]),all=groups.map(joined);
  if(!all.some(l=>/RELEVE ET INFORMATIONS BANCAIRES/i.test(l))||!all.some(l=>new RegExp('\\bPage '+(i+1)+'$','i').test(l)))throw Error('Pagination Crédit Mutuel non reconnue');
  const h=all.find(l=>/N[°º]\s*\d{5,}\s+en euros/i.test(l))?.match(/N[°º]\s*(\d{5,})\s+en euros/i);
  if(!h||account&&account!==h[1])throw Error('Compte Crédit Mutuel non reconnu ou plusieurs comptes dans le PDF');
  account=h[1];
  const header=groups.find(g=>g.parts.some(p=>/Débit EUROS/i.test(p.str))&&g.parts.some(p=>/Crédit EUROS/i.test(p.str)));
  if(!header)throw Error('Colonnes débit/crédit non reconnues');
  const dx=header.parts.find(p=>/Débit EUROS/i.test(p.str)).x,cx=header.parts.find(p=>/Crédit EUROS/i.test(p.str)).x,split=(dx+cx)/2+23;
  const amountSide=g=>g.parts.filter(p=>p.x>=dx-25&&money.test(p.str)).map(p=>({amount:Math.abs(cents(p.str)),credit:p.right>split}));
  for(const g of groups.filter(g=>g.y<header.y)){
   const line=joined(g),bal=line.match(/SOLDE (CREDITEUR|DEBITEUR) AU (\d{2}\/\d{2}\/\d{4})/i);
   if(bal){const a=amountSide(g);if(a.length!==1)throw Error('Solde illisible');const b={date:date(bal[2]),amount:(/^c/i.test(bal[1])?1:-1)*a[0].amount};if(!opening&&!rows.length)opening=b;else if(!closing)closing=b;else throw Error('Plusieurs soldes de clôture');continue}
   if(/Total des mouvements/i.test(line)){if(totals)throw Error('Plusieurs totaux de mouvements');const a=amountSide(g);if(!a.length||a.length>2||a.length===2&&a[0].credit===a[1].credit)throw Error('Totaux illisibles');totals={debit:a.filter(x=>!x.credit).reduce((s,x)=>s+x.amount,0),credit:a.filter(x=>x.credit).reduce((s,x)=>s+x.amount,0)};continue}
   const d=g.parts.filter(p=>p.x<dx-240&&dateRE.test(p.str));
   if(d.length===2){
    if(closing)throw Error('Opération après clôture');
    const a=amountSide(g),label=g.parts.filter(p=>p.x>=d[1].right-1&&p.x<dx-25).map(p=>p.str).join(' ').trim();
    if(a.length!==1||!label||!a[0].amount)throw Error('Opération Crédit Mutuel illisible');
    rows.push({bookingDate:date(d[0].str),valueDate:date(d[1].str),label,amount:a[0].credit?a[0].amount:-a[0].amount});
   }else if(d.length===1)throw Error('Date d’opération incomplète');
  }
 }
 if(!opening||!closing||!totals||!rows.length)throw Error('Relevé Crédit Mutuel incomplet');
 const debit=rows.reduce((s,r)=>s+Math.max(0,-r.amount),0),credit=rows.reduce((s,r)=>s+Math.max(0,r.amount),0);
 if(debit!==totals.debit||credit!==totals.credit||opening.amount+credit-debit!==closing.amount)throw Error('Écart avec les totaux ou les soldes : aucun import');
 return {kind:'bank',bank:'creditmutuel',account:account.slice(-4),start:opening.date,end:closing.date,opening:opening.amount,closing:closing.amount,debit,credit,rows};
}

export function parseBoursoBank(pages){
 const rows=[];let meta=null,opening=null,closing=null;
 const money=new RegExp('^'+amountPattern+'$'),dateRE=/^\d{2}\/\d{2}\/\d{4}$/;
 for(let i=0;i<pages.length;i++){
  const groups=groupsOf(pages[i]),all=groups.map(joined);
  if(!all.some(l=>/MOUVEMENTS EN EUR/i.test(l))){
   // An identified future-fee notice may follow the booked transactions on the same PDF.
   // Never interpret announced amounts as booked movements; require the confirmed closing,
   // same account, later period and exact pagination before skipping the appendix.
   const pageText=all.join(' '),notice=/Récapitulatif des frais à venir suite à des\s+incidents ou irrégularités/i.test(pageText)&&/seront prélevés sur votre\s+compte le mois prochain/i.test(pageText)&&all.some(l=>/^EN EUROS$/i.test(l))&&all.some(l=>/^Libellé Quantité Montant$/i.test(l));
   const a=all.map(l=>l.match(/\b(\d{5,})\s+\d{2}\s+EUR\s+.+?\s+du (\d{2}\/\d{2}\/\d{4}) au (\d{2}\/\d{2}\/\d{4})\s+(\d+)\s*\/\s*(\d+)$/i)).find(Boolean);
   if(!notice||!meta||closing===null||!a||a[1]!==meta.account||+a[4]!==i+1||+a[5]!==pages.length||date(a[2])<=meta.end||date(a[3])<date(a[2]))throw Error('Mouvements EUR non reconnus');
   continue;
  }
  const h=all.find(l=>/\bEUR du \d{2}\/\d{2}\/\d{4} au \d{2}\/\d{2}\/\d{4}/i.test(l))?.match(/\b(\d{5,})\s+\d{2}\s+EUR du (\d{2}\/\d{2}\/\d{4}) au (\d{2}\/\d{2}\/\d{4}).*\s(\d+)\/(\d+)$/i);
  if(!h||+h[4]!==i+1||+h[5]!==pages.length)throw Error('En-tête ou pagination BoursoBank non reconnu');
  const m={account:h[1],start:date(h[2]),end:date(h[3])};if(meta&&JSON.stringify(m)!==JSON.stringify(meta))throw Error('Plusieurs comptes ou périodes dans le PDF');meta=m;
  const header=groups.find(g=>g.parts.some(p=>p.str==='Débit')&&g.parts.some(p=>p.str==='Crédit')&&g.parts.some(p=>p.str==='Valeur'));
  if(!header)throw Error('Colonnes BoursoBank non reconnues');
  const dx=header.parts.find(p=>p.str==='Débit').x,cx=header.parts.find(p=>p.str==='Crédit').x,vx=header.parts.find(p=>p.str==='Valeur').x,split=(dx+cx)/2+23;
  const side=parts=>parts.filter(p=>p.x>=dx-25&&money.test(p.str)).map(p=>({amount:Math.abs(cents(p.str)),credit:p.right>split}));
  for(const g of groups.filter(g=>g.y<header.y)){
   const line=joined(g);
   if(/SOLDE AU\s*:/i.test(line)||/Nouveau solde en EUR/i.test(line)){
    const parts=groups.filter(z=>Math.abs(z.y-g.y)<3).flatMap(z=>z.parts),a=side(parts);
    if(a.length!==1)throw Error('Solde BoursoBank illisible');
    const balance=(a[0].credit?1:-1)*a[0].amount;
    if(/SOLDE AU\s*:/i.test(line)){if(opening!==null||rows.length)throw Error('Solde initial en double');opening=balance}
    else {if(closing!==null)throw Error('Solde final en double');closing=balance}continue;
   }
   const d=g.parts.filter(p=>dateRE.test(p.str));
   const first=d.find(p=>p.x<100),value=d.find(p=>Math.abs(p.x-vx)<20);
   if(first||value){
    if(!first||!value||closing!==null)throw Error('Date BoursoBank incomplète');
    const a=side(g.parts),label=g.parts.filter(p=>p.x>=first.right-1&&p.x<value.x-1).map(p=>p.str).join(' ').trim();
    if(a.length!==1||!label||!a[0].amount)throw Error('Opération BoursoBank illisible');
    rows.push({bookingDate:date(first.str),valueDate:date(value.str),label,amount:a[0].credit?a[0].amount:-a[0].amount});
   }
  }
 }
 if(!meta||opening===null||closing===null)throw Error('Relevé de compte BoursoBank incomplet');
 const debit=rows.reduce((s,r)=>s+Math.max(0,-r.amount),0),credit=rows.reduce((s,r)=>s+Math.max(0,r.amount),0);
 if(opening+credit-debit!==closing)throw Error('Écart avec le solde de clôture : aucun import');
 return {kind:'bank',bank:'boursobank',account:meta.account.slice(-4),start:meta.start,end:meta.end,opening,closing,debit,credit,rows};
}

export async function readCardPDF(buffer) {
  const pdfjs=await import('./vendor/pdf.min.js');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.js',import.meta.url).href;
  const task=pdfjs.getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useSystemFonts:true,disableFontFace:true,useWasm:false});
  try{
    const doc=await task.promise;
    if(doc.numPages>100)throw Error('PDF supérieur à 100 pages');
    const pages=[];
    for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i);pages.push((await p.getTextContent()).items);p.cleanup()}
    return pages[0].some(t=>/RELEVE ET INFORMATIONS BANCAIRES/i.test(t.str))?parseCreditMutuel(pages):pages[0].some(t=>/MOUVEMENTS EN EUR/i.test(t.str))?parseBoursoBank(pages):{kind:'card',...parseStatement(pages.map(textLines))};
  }finally{await task.destroy()}
}
