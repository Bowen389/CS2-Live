const C=require('./engine'),R=require('./radar'),W=require('./research_watch');
const assert=require('node:assert/strict'),fs=require('node:fs');
const read=name=>C.verified(C.csv(fs.readFileSync('data/'+name+'.csv','utf8'))).filter(b=>b.date<='2026-12-28');
function check(h,wide=null){
 const r=R.perspectives(h);
 const w=W.watch(h,r.signals,wide);
 assert.deepEqual(r.original,C.replay(h));
 return w;
}
const q=read('csqaq'),fp=read('confirmed');
for(const h of [q,fp]){
 const w=check(h);
 for(const event of w.history){
  const prefix=check(h.filter(x=>x.date<=event.date));
  assert.deepEqual(prefix.history,w.history.filter(x=>x.date<=event.date));
 }
 assert.equal(w.d.date,'2026-12-27');
 assert.equal(w.d.inside,false);
}
assert.deepEqual(check(q).history.filter(x=>x.type==='B2').map(x=>x.date),['2025-02-13','2025-10-22']);
assert.deepEqual(check(fp).history.filter(x=>x.type==='B2').map(x=>x.date),['2024-05-17','2025-04-28']);
const live=q.concat({date:'2026-12-29',high:1418.92,low:1405.65,close:1418.92});
const w=check(live);
assert.equal(w.b.from,w.d.date);
assert.equal(w.b.high,1424.72);
assert.equal(w.b.floor,1383.33);
assert.equal(w.score.subtotal,85);
assert.equal(w.score.total,null);
assert.equal(check(live,true).score.total,100);
assert.equal(check(live,false).score.total,85);
assert.match(W.report(w),/2\/3/);
assert(!check(q.concat({...live.at(-1),low:1400,close:1400})).now.includes('B2'));
const next=(close,n=1)=>live.concat(Array.from({length:n},(_,i)=>({date:C.plus(w.date,i+1),high:close,low:close,close})));
assert.equal(check(next(1424.72)).b.status,'等待突破');
assert.equal(check(next(1425)).b.status,'突破前高');
assert.equal(check(next(1383)).b.status,'跌破回踩低点');
assert.equal(check(next(1410,7)).b.status,'突破超时');
console.log('D / B2 / 突破、失效、撤回、超时与评分回归通过');
