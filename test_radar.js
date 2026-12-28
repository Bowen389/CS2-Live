const R=require('./radar'),C=require('./engine'),fs=require('node:fs'),assert=require('node:assert/strict');
const h=C.verified(C.csv(fs.readFileSync('data/csqaq.csv','utf8')));
const tmp=fs.mkdtempSync(require('node:os').tmpdir()+'/radar-');
(async()=>{
 let price=1;
 const mock=async(_,method,{marketHashNameList:a})=>{
  assert(a.length<=50);
  return {success:Object.fromEntries(a.map(n=>[n,{yyypSellPrice:price,yyypSellNum:1}]))};
 };
 const run=d=>R.sample(mock,tmp,d,async()=>{},()=>Date.parse(d+'T23:47:00+08:00'));
 assert.equal((await run('2026-12-03')).pass,null);
 price=2;
 assert.equal((await run('2026-12-06')).pass,true);
 assert.equal((await run('2026-12-07')).pass,null);
 assert.equal(R.compare(Array(499).fill(2),Array(499).fill(1)).pass,null);
 assert.equal(R.compare(Array(500).fill(2,0,275).fill(1,275),Array(500).fill(1)).pass,true);
 assert.equal((await R.sample(async()=>{throw Error('code 403')},tmp,C.cn(Date.now()).slice(0,10),async()=>{})).pass,null);
 for(const e of C.replay(h).events.slice(-6)){
  const i=h.findIndex(b=>b.date===e.signal);
  assert(R.radar(h.slice(0,i),h[i]).some(x=>x.score===100&&x.sign===e.sign&&x.rule===e.rule));
 }
 console.log('radar OK');
})().finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
