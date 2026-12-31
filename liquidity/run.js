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

const fs=require('node:fs'),pool=require('../breadth-pool.json'),assert=require('node:assert/strict')
const period=Number(process.env.MINUTES||30),ms=period*60000
assert([30,60].includes(period))
const test=process.argv.includes('--test')
let ids=test?Array.from({length:50},(_,i)=>i+1):fs.existsSync('pool.json')?require('./pool.json'):[]
assert(ids.length<=80&&ids.every(i=>Number.isInteger(i)&&i>0))
const pct=(a,b)=>100*(a/b-1)
const round=x=>Number.isFinite(x)?+x.toFixed(2):null
function fresh(t,now){
 const d=now-Date.parse(/Z|[+-]\d\d:\d\d$/.test(t)?t:t+'+08:00')
 return d>=-60000&&d<=ms
}
async function scan(){
 if(process.env.BIND==='1'){await request('sys/bind_local_ip','POST');await pause(2000)}
 const home=await request('current_data?type=init')
 const idx=home.sub_index_data.find(x=>+x.id===1)
 const rows={},asks={},errors=[]
 const candidates=new Map()
 for(let i=0;i<pool.length;i+=50){
  await pause(2000)
  const names=pool.slice(i,i+50)
  try{
   const {success}=await request('goods/getPriceByMarketHashName','POST',{marketHashNameList:names})
   for(const k of names){
    const x=success[k]
    if(x?.yyypSellNum>0&&+x.yyypSellPrice>0)asks[k]=+x.yyypSellPrice
    if(asks[k]>=50&&Number.isInteger(+x.goodId)&&+x.goodId>0)candidates.set(+x.goodId,+x.yyypSellNum)
   }
  }catch(e){errors.push(e.message)}
 }
 if(!ids.length){
  assert(Object.keys(asks).length>=650&&candidates.size>=50,'首轮在售覆盖不足或无 goodId')
  ids=[...candidates].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,50).map(x=>x[0])
 }
 for(const id of ids){
  await pause(2000)
  try{
   const x=(await request('info/good?id='+id)).goods_info
   rows[id]={name:x.name||x.market_hash_name,t:x.updated_at,a:+x.yyyp_sell_price,b:+x.yyyp_buy_price,n:+x.yyyp_buy_num,s:+x.yyyp_sell_num}
  }catch(e){errors.push(e.message)}
 }
 return {time:Date.now(),index:+idx.market_index,t:idx.updated_at,rows,asks,errors}
}
function valid(x,now){
 return x&&fresh(x.t,now)&&x.a>=x.b&&x.b>0&&x.n>0&&x.s>0
}
function report(c,p){
 if(p&&Math.abs(c.time-p.time-ms)>ms*.2)p=null
 const changes=Object.keys(c.asks).filter(k=>p?.asks[k]>0).map(k=>pct(c.asks[k],p.asks[k]))
 const items=[],bad=[]
 let hits=0,pairs=0
 for(const id of ids){
  const x=c.rows[id],y=p?.rows[id]
  if(!valid(x,c.time)){bad.push(id);continue}
  const gap=100*(1-x.b/x.a)
  const r={id,...x,折价百分比:round(gap),状态:'等待可比报价'}
  if(p&&valid(y,p.time)&&Date.parse(x.t)>Date.parse(y.t)){
   pairs++
   const db=pct(x.b,y.b),da=pct(x.a,y.a),dn=pct(x.n,y.n),ds=pct(x.s,y.s),dg=gap-100*(1-y.b/y.a)
   const warn=db<=-1&&dg>=0.8
   if(warn)hits++
   Object.assign(r,{求购变化:round(db),在售变化:round(da),求购量变化:round(dn),在售量变化:round(ds),折价扩大百分点:round(dg),
    状态:warn?(dn<=-20?'求购价量齐退':'求购走弱'):db>=1&&dg<=-0.8?'价差修复':'未触发'})
  }
  items.push(r)
 }
 const ok=fresh(c.t,c.time)&&c.index>0
 return {采样时间:new Date(c.time).toISOString(),指数:ok?c.index:null,指数变化:ok&&p&&fresh(p.t,p.time)&&p.t!==c.t?round(pct(c.index,p.index)):null,
 可比在售:changes.length,在售下跌占比:changes.length>=500?round(100*changes.filter(x=>x<0).length/changes.length):null,
 可比重点品种:pairs,求购走弱数:hits,重点池:pairs<10||pairs<ids.length*.8?'样本不足':hits/pairs>=.3?'集中走弱':'未触发集中预警',
 异常或过期:bad,items,errors:c.errors}
}
if(process.argv.includes('--test')){
 const make=(time,b,n)=>({time,t:new Date(time).toISOString(),index:760,asks:{},rows:Object.fromEntries(ids.map(id=>[id,{a:100,b,n,s:100,t:new Date(time).toISOString()}]))})
 const t=Date.now(),p=make(t-ms,98,100),c=make(t,95,65)
 assert.equal(report(c,p).items[0].状态,'求购价量齐退')
 assert.equal(report(make(t,101,60),p).items.length,0)
 assert.equal(report(c,null).可比重点品种,0)
 assert.equal(report(make(t+ms,95,65),p).可比重点品种,0)
 assert.equal(report({...c,rows:p.rows},p).可比重点品种,0)
 assert.equal(report(make(t,99,110),p).items[0].状态,'价差修复')
 assert.equal(report(c,p).重点池,'集中走弱')
 assert.equal(report(c,p).可比重点品种,50)
 console.log('8 checks passed')
}else main().catch(e=>{console.error(e.message);process.exitCode=1})
async function main(){
 const c=await scan(),day=new Date(c.time+28800000).toISOString().slice(0,10)
 const history=[day,new Date(c.time+28800000-86400000).toISOString().slice(0,10)]
 .map(d=>d+'.jsonl').filter(f=>fs.existsSync(f)).flatMap(f=>fs.readFileSync(f,'utf8').trim().split('\n').map(x=>JSON.parse(x)))
 const p=history.sort((a,b)=>Math.abs(c.time-a.time-ms)-Math.abs(c.time-b.time-ms))[0]
 const r=report(c,p)
 if(!Object.keys(c.rows).length)throw Error('详情全部失败 '+c.errors[0])
 if(!fs.existsSync('pool.json'))fs.writeFileSync('pool.json',JSON.stringify(ids))
 fs.appendFileSync(day+'.jsonl',JSON.stringify(c)+'\n')
 fs.writeFileSync('latest.json',JSON.stringify(r,null,2))
 const show=v=>v??'—'
 const missing=ids.filter(id=>c.rows[id]?.n===0&&fresh(c.rows[id].t,c.time)&&p&&Math.abs(c.time-p.time-ms)<=ms*.2&&valid(p.rows[id],p.time))
 const lines=['# 悠悠有品 · '+r.重点池,new Date(c.time).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+' 北京时间 · 指数 '+show(r.指数)+' · 变化% '+show(r.指数变化),
 '可比在售 '+r.可比在售+' · 下跌占比% '+show(r.在售下跌占比)+' · 可比重点 '+r.可比重点品种+'/50 · 走弱 '+r.求购走弱数,
 '求购数量降至零（需复核） '+(missing.join(', ')||'未观察到')+' · 异常或过期 '+r.异常或过期.length+' · 请求错误 '+c.errors.length,
 '按约30分钟比较，首次或缺数据时不判正常。求购总数不能代表买一深度。仅观察，不下单。',
 '|品种|在售|求购|折价%|售变%|购变%|求购量变%|价差扩大(百分点)|状态|\n|---|---:|---:|---:|---:|---:|---:|---:|---|']
 for(const x of r.items.sort((a,b)=>(b.折价扩大百分点??-999)-(a.折价扩大百分点??-999)))
 lines.push('|'+[String(x.name).replace(/[|<>\r\n]/g,' '),x.a,x.b,x.折价百分比,x.在售变化,x.求购变化,x.求购量变化,x.折价扩大百分点,x.状态].map(show).join('|')+'|')
 const body=lines.join('\n\n').replaceAll('|\n\n|','|\n|')
 fs.writeFileSync('latest.md',body)
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,body)
 if(missing.length||r.重点池==='集中走弱'||r.items.length<40)console.log('::warning::请复核流动性报告与数据覆盖')
}
