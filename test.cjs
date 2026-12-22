function pdfFixture(total='25,00'){
 const lines=[['40','760','0000********1234 du 01/03/2026 au 31/03/2026 1/1'],['40','720','02/03/2026    CARTE 01/03/26 Market Test    12,50'],['40','700','02/03/2026    CARTE 01/03/26 Market Test    12,50'],['40','650','A VOTRE DEBIT LE 01/04/2026    '+total]];
 return pdfFromLines(lines);
}
function pdfFromLines(lines){
 const stream=lines.map(([x,y,l])=>'BT /F1 10 Tf '+x+' '+y+' Td ('+l+') Tj ET').join('\n');
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'];
 let result='%PDF-1.4\n',offsets=[0];for(let i=0;i<objs.length;i++){offsets.push(Buffer.byteLength(result));result+=(i+1)+' 0 obj\n'+objs[i]+'\nendobj\n'}let xref=Buffer.byteLength(result);result+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';return Buffer.from(result);
}

const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
(async()=>{let server=http.createServer((req,res)=>{let f=path.join(__dirname,req.url==='/'?'index.html':req.url);res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':f.endsWith('.json')?'application/json':'image/svg+xml');try{res.end(fs.readFileSync(f))}catch{res.statusCode=404;res.end()}}).listen(8767,'127.0.0.1');let browser;try{
browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox']});const ctx=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto('http://127.0.0.1:8767');await page.locator('.vision').waitFor();

const seeded=await page.evaluate(()=>{let s=wensure();s.accounts=[{id:'p',name:'Pro',scope:'Professionnel',currency:'EUR'},{id:'j',name:'Joint',scope:'Foyer',currency:'EUR',wealthNames:['Personne A','Personne B']},{id:'i',name:'Perso',scope:'Personnel',currency:'EUR'}];let tx=(id,accountId,amount,category,label)=>({id,accountId,amount,category,label,date:'2026-04-01',source:'pdf-bank'});s.transactions=[tx('a','p',-100000,'Versement de salaire','VIR vers perso'),tx('b','i',100000,'Salaire','VIR de pro'),tx('c','j',80000,'Apport titulaire','VIR titulaire'),tx('d','j',100000,'Apport conjoint','VIR conjoint'),tx('e','j',10000,'CAF','VIR CAF'),tx('f','j',-30000,'Alimentation','CARTE TEST'),tx('g','j',-100000,'Logement et charges','PRLV LOGEMENT'),tx('h','j',-5000,'Divers','VIR Epargne programmee'),tx('i','j',20000,'À classer','VIR LIVRET A'),tx('k','j',2500,'Remboursements','VIR remboursement')];s.rules=[{id:'r',match:'test',category:'Alimentation',accountId:'j'}];s.transferLinks=[];save();return s.transactions.length});assert.equal(seeded,10);
await page.locator('nav [data-tab="Wealth"]').click();
const a=await page.evaluate(()=>{let r=w5actual(w5all(),2026);return {r,archives:wstate().accounts.filter(x=>x.archived).map(x=>x.id),total:wstate().transactions.length,rules:wstate().rules.length,house:w5house().id}});
assert.deepEqual(a.archives,['p','i']);assert.equal(a.total,10);assert.equal(a.rules,1);assert.equal(a.house,'j');assert.equal(a.r.income,190000);assert.equal(a.r.gross,130000);assert.equal(a.r.refund,2500);assert.equal(a.r.expense,127500);assert.equal(a.r.margin,62500);assert.equal(a.r.savingOut,5000);assert.equal(a.r.savingIn,20000);assert.equal(a.r.net,77500);
assert.equal(await page.locator('.wealth-nav button').count(),5);
await page.locator('.wealth-nav [data-wealth="tab:Budget"]').click();
await page.locator('[data-wealth="planV5"]').click();
const plan={kind:'life-os-wealth-plan',version:1,year:2027,categories:[{name:'Logement et charges',monthly:1000},{name:'Alimentation',monthly:400},{name:'Vacances',monthly:100},{name:'Camping-car',monthly:0}],campingBefore:150,reserveMonths:3,vacationAnnual:1200,householdIncomeMin:3000,householdIncomeMax:4000};
await page.locator('#w5planfile').setInputFiles({name:'synthetic-plan.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plan))});
await page.locator('.editor-overlay').waitFor({state:'detached'});
const sc=await page.evaluate(()=>{let p=w5get(),b=w5base(w5all());return ['before','after','swiss','stable'].map(k=>w5scenario(p,b,k))});assert.equal(sc[0].cost,165000);assert.equal(sc[1].cost,150000);assert.equal(sc[0].margin,25000);assert.equal(sc[2].margin,null);assert.equal(sc[3].income,null);

assert.equal(await page.locator('.w51-tile').count(),3);assert.equal(await page.locator('.w51-detail').getAttribute('open'),null);
await page.locator('[data-wealth="scenarioV5:after"]').click();await page.locator('[name=i0]').fill('850');await page.locator('[data-w5-form=scenario] button[type=submit]').click();await page.locator('.editor-overlay').waitFor({state:'detached'});
assert.equal(await page.evaluate(()=>w5scenario(w5get(),w5base(w5all()),'after').margin),45000);
await page.locator('[data-wealth="swissImport"]').click();
const sim={kind:'life-os-swiss-illustration',version:1,gross1:60000,gross2:48000,share1:60,share2:60,fx:1,other:0};
await page.locator('#w51simfile').setInputFiles({name:'synthetic-simulation.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sim))});await page.locator('.editor-overlay').waitFor({state:'detached'});
assert.equal(await page.evaluate(()=>w51calc(w51get()).income),540000);
assert.equal(await page.evaluate(()=>w51calc({gross1:1,gross2:1,share1:60,share2:60,fx:1,other:null}).income),null);
await page.locator('[data-scenario=swiss] [data-wealth="swissEdit"]').click();await page.locator('[name=share1]').fill('50');await page.locator('[name=fx]').fill('1.1');await page.locator('[data-w5-form=swissIllustration] button[type=submit]').click();await page.locator('.editor-overlay').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>w51calc(w51get()).income),539000);
await page.locator('[data-wealth="scenarioV5:swiss"]').click();assert.equal(await page.locator('[name=i0]').count(),0);await page.locator('[name=c0]').fill('1600');await page.locator('[name=confirmed]').check();await page.locator('[data-w5-form=scenario] button[type=submit]').click();await page.locator('.editor-overlay').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>w5scenario(w5get(),w5base(w5all()),'swiss').cost),210000);
assert.equal(await page.evaluate(()=>wstate().transactions.length),10);
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'wealth-landscape.png'});await page.setViewportSize({width:820,height:1180});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'wealth-portrait.png'});
await page.locator('.w51-detail summary').click();await page.locator('[name=w5Scenario]').selectOption('stable');assert.equal(await page.locator('.w51-detail').getAttribute('open'),'');
await page.locator('.wealth-nav [data-wealth="tab:Transactions"]').click();
const pdf={name:'synthetic-card.pdf',mimeType:'application/pdf',buffer:pdfFixture()};
async function importPDF(file){await page.locator('[data-wealth="importPDF"]').click();await page.locator('[data-wealth-form=pdfFiles] select[name=accountId]').selectOption('j');await page.locator('#wpdffiles').setInputFiles(file);await page.locator('[data-wealth-form=pdfFiles] button[type=submit]').click();await page.getByText('Vérifier les relevés PDF',{exact:true}).waitFor()}
await importPDF(pdf);assert(await page.evaluate(()=>wpdfBatch.valid.length===2));await page.locator('[data-wealth="commitPDF"]').click();await page.locator('.editor-overlay').waitFor({state:'detached'});assert(await page.evaluate(()=>wstate().transactions.filter(t=>t.source==='pdf-card').length===2&&w5all().length===8));await importPDF(pdf);assert(await page.evaluate(()=>wpdfBatch.valid.length===0));await page.locator('.editor-overlay [data-v2=close]').click();
const matched=await page.evaluate(()=>{wstate().transactions.push({id:'settlement',accountId:'j',amount:-2500,date:'2026-04-01',source:'pdf-bank',label:'Relevé différé Carte 0000********1234',category:'À classer'});let a=w5actual(w5all(),2026);save();return {gross:a.gross,rows:w5all().length}});assert.equal(matched.gross,132500);assert.equal(matched.rows,10);
await page.waitForFunction(async()=> (await read())?.wealthLedger?.transactions?.length===13 && !!(await read())?.wealthPlanV5);await page.evaluate(()=>navigator.serviceWorker.ready);await ctx.setOffline(true);await page.reload();await page.waitForFunction(()=>wstate().transactions.length===13&&!!w5get()&&!!w51get());assert(await page.evaluate(()=>w5cfg().migration===1&&wstate().rules.length===1));await ctx.setOffline(false);
assert.deepEqual(errors,[]);console.log('V5 smoke test passed');
}finally{await browser?.close();server.close()}})().catch(e=>{console.error(e);process.exit(1)});
