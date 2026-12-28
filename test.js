'use strict';
const C=require('./engine'),F=require('./firepulse'),L=require('./ledger');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const read=f=>C.csv(fs.readFileSync(path.join(__dirname,f),'utf8'));
const h=C.verified(read('data/confirmed.csv')).filter(x=>x.date<='2026-12-27');
const ref=read('examples/reference.csv'),base=h.slice(0,1438);
const am=require('./examples/quote.json'),pm=require('./examples/afternoon.json');
assert.equal(base.at(-1).date,'2026-12-25');
let total=0;
for(const mode of ['Index','V1'])for(const level of C.LEVELS){
  const es=C.replay(base,level,mode).events;
  const expected=ref.filter(r=>r.mode===mode&&+r.threshold===level);
  const buys=es.filter(e=>e.sign>0);
  assert.equal(buys.length,expected.length);
  for(const [i,b] of buys.entries()){
    const s=es.find(e=>e.id===b.id&&e.sign<0),x=expected[i];
    assert.deepEqual([b.wave,b.rule,b.signal,b.fill,s?.signal??'',s?.fill??''],
      [+x.wave,x.rule,x.signal,x.entry,x.sell_signal,x.exit]);
    total++;
  }
}
assert.equal(total,498);
console.log('通过 • 22 组设定共 498 条历史批次与原报告匹配');
const br=read('examples/firepulse_4h.csv'),sample=C.intraday(h,br);
assert.deepEqual(sample.map(x=>x.raw),[...Array(4).fill('维持 A'),'买入 B','买入 B',...Array(6).fill('减仓 A')]);
assert.ok(sample.every(x=>x.raw===x.alt));
const q18={index_id:11,asof:'2026-12-18T20:00+08:00',price:662.10,high:662.44,low:656.09,previous_close:656.76};
const r18=C.scan(h,q18);
assert.equal(r18.levels[0].raw.text,'买入 B');
assert.equal(r18.levels[0].raw.signals[0].fill,'');
assert.equal(r18.levels[0].raw.signals[0].planned,'2026-12-19');
assert.equal(r18.v1,null);
const altered=h.map(x=>x.date>='2026-12-18'?{date:x.date,high:9999,low:1,close:123}:x);
assert.deepEqual(r18,C.scan(altered,q18));
const reversal=C.scan(h,{...q18,asof:'2026-12-18T22:00+08:00',price:657});
assert.equal(reversal.levels[0].raw.text,'维持 A');
assert.deepEqual(r18.prior,reversal.prior);
console.log('通过 • 四小时样本聚合吻合，替换当日终值及未来日线无影响，假设回落时买点可撤回');
const r=C.scan(h,am),s=C.scan(h,pm),t=C.clock(am.asof);
assert.equal(r.f,586/1440);assert.equal(s.f,926/1440);
assert.equal(s.levels[0].weighted.toFixed(2),'750.04');
assert.ok(r.levels.every(x=>x.raw.text==='维持 B'&&x.same));
assert.ok(s.levels.every(x=>x.raw.text==='维持 B'&&x.same));
assert.ok(Math.abs(r.levels[0].raw.held[0].stop-739.488)<1e-6);
const touch=price=>C.scan(h,{...pm,low:739,price}).levels[0];
assert.equal(touch(739.49).raw.text,'维持 B');
assert.equal(touch(739.48).raw.text,'退出 B');
assert.equal(touch(739.48).same,false);
assert.equal(touch(739.48).raw.signals[0].planned,'2026-12-29');
assert.ok(C.scan(h,{...q18,n:773,up:580}).v1);
assert.equal(C.scan(h,{...q18,n:773,up:200}).v1.raw.text,'维持 A');
assert.throws(()=>C.scan(h,{...am,low:752}));
assert.throws(()=>C.scan(h.slice(0,-1),am));
assert.throws(()=>C.scan([...h,h.at(-1)],am));
assert.throws(()=>C.quote(am,t+900001));
assert.throws(()=>C.quote(am,t-1));
assert.throws(()=>C.quote({...am,index_id:8}));
assert.throws(()=>C.scan(h,{...am,previous_close:690}));
assert.equal(C.quote({...am,asof:t/1000}).t,t);
assert.equal(C.quote({...am,asof:'2026-12-28T01:46:00Z'}).local,'2026-12-28T09:46:00');
const raw=h.slice(-6).map(b=>[b.date,b.low,b.high,b.low,b.close]);
assert.deepEqual(F.reconcile(base,am,raw),h);
assert.deepEqual(F.reconcile(base,am,h.slice(-6)),h);
assert.throws(()=>F.reconcile(base,am,raw.slice(0,-1)));
assert.throws(()=>F.reconcile(base,am,[...raw,...raw]));
const sampleAPI={indexBasicInfo:{id:11,latest_time:am.asof,previous_day_index:am.previous_close,
 max_index:am.high,min_index:am.low,current_index:am.price},updownBasicInfo:{up_count:9999}};
assert.deepEqual(F.fromHome(sampleAPI),am);
console.log('通过 • 时间口径、跟踪线边界、缺数停报、广度隔离、接口模拟及跨日校验');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cs2-'));
try{
  L.put(tmp,r);L.put(tmp,r);L.put(tmp,s);
  assert.throws(()=>L.put(tmp,r));
  assert.equal(fs.readFileSync(path.join(tmp,'2026-12-28.jsonl'),'utf8').trim().split('\n').length,2);
  L.put(tmp,r18);L.put(tmp,reversal);
  assert.equal(L.audit(tmp,h)[0].final,'买入 B');
  assert.equal(L.audit(tmp,h).length,1);
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
console.log('通过 • 同一快照去重、迟到报价拒绝、次日复核');
const {manualQuote}=require('./scan');
assert.deepEqual(C.quote(manualQuote('2026-12-28 09:46 752.92 752.91 750.68 750.97')),C.quote(am));
assert.throws(()=>manualQuote('2026-12-28 09:46 752.92 752.91 750.68 600'));
assert.throws(()=>manualQuote('2026-12-28 09:46 752.92 752.91 750.68 750.97 unexpected'));
console.log('通过 • 手工报价时间与高低点校验');
const {nextDelay}=require('./watch');
for(const [input,expected] of [['00:00','00:07'],['15:07','15:37'],['21:42','22:07'],['23:58','00:07']]){
  const now=C.clock('2026-12-28T'+input+'+08:00');
  assert.equal(C.cn(now+nextDelay(now)).slice(11,16),expected);
}
console.log('通过 • 本地半小时调度与跨日切换');
const blocked=F.responseError(403,{message:'IP 192.0.2.1 不在白名单 secret-marker'},'');
assert.match(blocked.message,/IP 限制/);
assert.doesNotMatch(blocked.message,/192\.0\.2|secret-marker/);
assert.match(F.responseError(403,{reason:'IP_NOT_IN_WHITELIST'},'').message,/IP 限制/);
assert.match(F.responseError(403,{reason:'invalid api key'},'').message,/令牌或密钥问题/);
assert.match(F.responseError(403,null,'<html>Forbidden</html>').message,/收到网页/);
assert.match(F.responseError(403,{message:'Forbidden'},'').message,/未能确认/);
console.log('通过 • 服务拒绝分类与日志脱敏');
