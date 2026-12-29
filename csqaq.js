'use strict';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function request(path,method='GET',body){
 const token=process.env.CSQAQ_TOKEN?.trim();
 if(!token)throw Error('缺少 CSQAQ_TOKEN');
 const r=await fetch('https://api.csqaq.com/api/v1/'+path,{method,redirect:'error',body:JSON.stringify(body),headers:{ApiToken:token,...(body?{'Content-Type':'application/json'}:{})},signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error(path+' HTTP '+r.status);
 const x=await r.json().catch(()=>null);
 if(!x||+x.code!==200)throw Error(path+' code '+Number(x?.code));
 return x.data;
}
async function collect(){
 await request('sys/bind_local_ip','POST');
 console.log('CSQAQ 已绑定本轮出口');
 await pause(1600);
 const k=await request('sub/kline?id=1&type=1day');
 await pause(1600);
 const home=await request('current_data?type=init');
 const item=home.sub_index_data.find(v=>+v.id===1);
 if(!item||!(item.name==='饰品指数'||item.name_key==='init'))throw Error('无法确认 CSQAQ 饰品指数');
 return {k,item};
}
const C=require('./engine'),fs=require('node:fs'),L=require('./ledger'),{summary}=require('./scan');
function day(t){
 const s=String(t).trim().replaceAll('/','-');
 if(/^\d{4}-\d\d-\d\d$/.test(s))return C.plus(s,0);
 return C.cn(C.clock(s)).slice(0,10);
}
function normalize({k,item},now){
 const t=C.clock(item.updated_at),date=C.cn(t).slice(0,10);
 const bars=k.map(x=>({date:day(x.t),high:+x.h,low:+x.l,close:+x.c})).filter(x=>x.date<date).sort((a,b)=>a.date.localeCompare(b.date));
 let i=bars.length-1;
 while(i>0&&C.plus(bars[i-1].date)===bars[i].date)i--;
 const h=C.verified(bars.slice(i));
 C.check(C.plus(h.at(-1).date)===date,'日线未更新到昨日');
 const q={source:'CSQAQ',index_id:1,asof:C.cn(t)+'+08:00',high:+item.high,low:+item.low,price:+item.market_index,previous_close:h.at(-1).close};
 C.quote(q,now);
 if(Number.isFinite(item.chg_num))C.check(Math.abs(q.price-q.previous_close-item.chg_num)<.06,'昨日收盘与涨跌点数不一致');
 return {h,q};
}
function compare(h,f){
 const start=[h[0].date,f[0].date].sort().at(-1),end=[h.at(-1).date,f.at(-1).date].sort()[0];
 const both=[h,f].map(a=>a.filter(x=>x.date>=start&&x.date<=end));
 if(both[0].length<220)return '共同日线不足 220 天，暂不比较。';
 const from=both[0][169].date;
 const events=both.map(a=>C.replay(a,1).events.filter(e=>e.signal>=from));
 const lines=['## CSQAQ 与 Firepulse 同日信号核对','',start+' 至 '+end+' 同日起算，前 169 日预热。从 '+from+' 起统计 1% 档纯指数信号，按日期、买卖方向、A/B 批次匹配。','',
 '| 信号 | CSQAQ | Firepulse | 同日 |','|---|---:|---:|---:|'];
 for(const rule of ['A','B'])for(const sign of [1,-1]){
  const [a,b]=events.map(es=>es.filter(e=>e.rule===rule&&e.sign===sign).map(e=>e.signal));
  lines.push('| '+rule+(sign>0?' 买':' 卖')+' | '+a.length+' | '+b.length+' | '+a.filter(d=>b.includes(d)).length+' |');
 }
 for(let i=0;i<2;i++)lines.push('',(i?'Firepulse':'CSQAQ')+' 最近信号 '+events[i].slice(-6).map(x=>x.signal+' '+x.rule+(x.sign>0?'买':'卖')).join('、'));
 return lines.join('\n');
}
async function main(){
 const data=await collect(),{k,item}=data;
 const safe=t=>String(t).replace(/[^0-9TZ:+. -]/g,'').slice(0,30);
 console.log('CSQAQ 行情核验',safe(item.updated_at),+item.market_index,+item.high,+item.low,+item.chg_num,k.length,[...k.slice(0,2),...k.slice(-2)].map(x=>safe(x.t)+'/'+Number(x.c)).join(' '));
 const {h,q}=normalize(data,Date.now());
 const cache='data/csqaq.csv';
 if(fs.existsSync(cache)){
   const saved=C.verified(C.csv(fs.readFileSync(cache,'utf8')));
   const overlap=h.find(x=>x.date===saved.at(-1).date);
   C.check(overlap&&Math.abs(overlap.close-saved.at(-1).close)<0.011,'已收日线发生修订或缺少重叠，请复核');
   const extra=h.filter(x=>x.date>saved.at(-1).date);
   h.splice(0,h.length,...C.verified(saved.concat(extra)));
 }
 const r=C.scan(h,q,Date.now());
 const f=C.verified(C.csv(fs.readFileSync('data/confirmed.csv','utf8')));
 const note=compare(h,f);
 const dir='logs/csqaq',update=L.put(dir,r);
 const R=require('./radar'),folder=dir+'/v2';
 const hits=R.radar(h,r.b,true);
 let breadth;
 try{breadth=await R.sample(request,folder,r.b.date,pause)}
 catch{breadth={count:0,start:r.local,end:C.cn(Date.now()),ref:C.plus(r.b.date,-3),pass:null,status:'快照读写失败'}}
 const perspectives=R.perspectives([...h,r.b]);
 const monitor={local:r.local,price:r.b.close,hits,breadth,state:perspectives.state,position:r.levels[0].raw.text};
 let researchText;
 try{
  const W=require('./research_watch');
  monitor.research=W.watch([...h,r.b],perspectives.signals,breadth.pass);
  researchText=W.report(monitor.research);
  if(monitor.research.now.length)console.log('::notice::研究观察变化，请手动核对 Firepulse：'+monitor.research.now.join('、'));
 }catch{
  monitor.research={unavailable:true};
  researchText='## 研究观察区暂不可用，原策略继续运行\n\n';
  console.log('::warning::研究观察计算失败');
 }
 fs.mkdirSync(folder,{recursive:true});
 fs.appendFileSync(folder+'/'+r.b.date+'.jsonl',JSON.stringify(monitor)+'\n');
 if(hits.length)console.log('::notice::接近或触发买卖点，请手动复核 Firepulse');
 const md=R.report(monitor)+researchText+summary(r,'CSQAQ 饰品指数 · API 实采',update,L.audit(dir,h))+'\n已收日线 '+h[0].date+' 至 '+h.at(-1).date+'，共 '+h.length+' 根。本报告仅用 CSQAQ 计算，旧站数据仅供对照。\n\n'+note+'\n';
 fs.mkdirSync('out',{recursive:true});
 fs.writeFileSync('data/csqaq.csv',C.csvOut(h));
 fs.writeFileSync('out/latest.md',md);
 fs.writeFileSync('out/index.html',require('./scan').dashboard(h,q,'CSQAQ 饰品指数 · API 快照'));
 fs.writeFileSync('out/latest.json',JSON.stringify({q,monitor,levels:r.levels,prior:r.prior},(key,v)=>key==='events'?undefined:v,2));
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
 console.log('CSQAQ 试算完成',r.local,r.b.close,r.levels[0].raw.text);
}
if(require.main===module)main().catch(e=>{console.error('CSQAQ 停止更新',e.message.slice(0,100));process.exitCode=1});
module.exports={normalize,compare};
