'use strict';
const C=require('./engine'),fs=require('node:fs'),pool=require('./breadth-pool.json');
const id=require('node:crypto').createHash('sha256').update(JSON.stringify(pool)).digest('hex');
function perspectives(bars){
 const signals=[],used=new Set();
 let lastB,state;
 const original=C.replay(bars,1,'Index',({i,j,k,c,repair,pull,hi2,trend,accel})=>{
  const date=bars[i].date;
  if(i===bars.length-1)state={pivot:k==null?null:bars[k].date,age:k==null?null:i-k,
   hi2,trend,accel,previous:lastB?.date,repeat:pull&&used.has('B'+k)};
  for(const [rule,key,ok] of [['B',k,pull],['A',j,repair]]){
   if(!ok||used.has(rule+key))continue;
   used.add(rule+key);
   const pivot=bars[key].date;
   signals.push({date,pivot,rule,sign:1,scope:'flat',reason:rule==='B'?'回踩再突破':'深跌修复'});
   if(rule==='B'){
    if(lastB&&i-lastB.i<=34&&k>lastB.i&&c>lastB.c&&
       bars.slice(lastB.i+1,i+1).every(x=>x.low>=lastB.c)){
     signals.push({date,pivot,rule,sign:1,scope:'restart',reason:lastB.date+' 后低点抬高并再突破'});
    }
    lastB={i,date,c};
   }
  }
 });
 return {original,signals,state};
}
function radar(h,b,extra=false){
 const hits=new Map();
 for(let i=0;i<=20;i++)for(const dir of i?[1,-1]:[1]){
  const bp=i*5*dir,close=b.close*(1+bp/10000);
  const bar={...b,close,high:Math.max(close,b.high),low:Math.min(close,b.low)};
  const bars=[...h,bar];
  const result=extra?perspectives(bars):{original:C.replay(bars),signals:[]};
  for(const e of [...result.original.signals,...result.signals.filter(s=>s.date===b.date)]){
   const key=(e.scope||"original")+e.rule+e.sign;
   if(!hits.has(key))hits.set(key,{scope:e.scope||"original",pivot:e.pivot,rule:e.rule,sign:e.sign,reason:e.reason,bp,close,score:100-i});
  }
 }
 return [...hits.values()];
}
function compare(prices,base){
 let n=0,up=0;
 prices.forEach((p,i)=>{if(p>0&&base[i]>0){n++;if(p>base[i])up++}});
 return {n,up,pass:n>=500?up/n>=.55:null};
}
async function sample(request,dir,date,wait,now=Date.now){
 const ref=C.plus(date,-3),prices=[],start=C.cn(now());
 let error='';
 try{
  for(let i=0;i<pool.length;i+=50){
   await wait(1700);
   const names=pool.slice(i,i+50);
   const {success}=await request('goods/getPriceByMarketHashName','POST',{marketHashNameList:names});
   if(!success)throw Error('format');
   for(const name of names){
    const x=success[name],p=Number(x?.yyypSellPrice);
    prices.push(x?.yyypSellNum>0&&Number.isFinite(p)&&p>0?p:null);
   }
  }
 }catch(e){error='报价中断 '+(e.message.match(/(?:HTTP|code) \d+/)?.[0]||'请检查接口');}
 const end=C.cn(now()),count=prices.filter(Boolean).length;
 const info={start,end,ref,count,total:pool.length,n:0,up:0,pass:null};
 if(error||count<500||!start.startsWith(date)||!end.startsWith(date))
  return {...info,status:error||'样本不足或跨日'};
 fs.mkdirSync(dir,{recursive:true});
 const file=d=>dir+'/'+d+'.json';
 if(end.slice(11,13)==='23'){
  fs.writeFileSync(file(date),JSON.stringify({id,start,end,prices}));
 }
 if(!fs.existsSync(file(ref)))return {...info,status:'缺少三天前晚间快照，等待积累'};
 const base=JSON.parse(fs.readFileSync(file(ref),'utf8'));
 if(base.id!==id||!base.end.startsWith(ref+'T23:'))return {...info,status:'基准无效'};
 const result=compare(prices,base.prices);
 return {...info,...result,base:base.end,status:result.pass===null?'有效配对不足':result.pass?'通过':'未通过'};
}
function report({hits,breadth:b,local,price,state:s,position}){
 const lines=['## '+(hits.length?'建议手动复核 Firepulse':'三个视角均未接近新信号'),'',
  '北京时间 '+local.replace('T',' ')+' · 指数 '+price.toFixed(2),'',
  '| 视角 | 当前判断 | 触发或接近 |','|---|---|---|'];
 const gate=b.pass===null?'广度待核验':b.pass?'广度通过':'广度未通过';
 for(const [scope,title] of [['original','原策略'],['flat','空仓入场'],['restart','B 二次启动']]){
  const group=hits.filter(x=>x.scope===scope),now=group.filter(x=>!x.bp);
  const status=scope==='original'?position:now.length?now.map(x=>x.rule).join('/')+' 结构触发':
   scope==='flat'?'无新入场结构':'等待新的回踩突破';
  const details=group.map(x=>x.rule+(x.sign>0?' 买入':' 卖出或减仓')+' · '+x.score+' 分 · '+
   (x.bp?'试算至 '+x.close.toFixed(2)+'（'+(x.bp/100).toFixed(2)+'%）':'现价触发')+' · '+x.reason).join('<br>');
  lines.push('| '+title+' | '+status+(now.some(x=>x.sign>0)?' · '+gate:'')+' | '+(details||'—')+' |');
 }
 lines.push('', '最近一次已收日线的空仓 B 信号为 '+(s.previous||'暂无')+'。'+
  (s.pivot?'最近确认的回踩低点为 '+s.pivot+'，已过 '+s.age+' 天。'+(s.age>8?'已超过 2～8 天窗口。':s.repeat?'同一低点已提示。':''):'暂无可用回踩低点。')+
  '前两日高点 '+s.hi2.toFixed(2)+'。价格突破只是条件之一。',
  '', '空仓视角独立识别 A/B。二次启动是其中的 B 子集，要求前一次 B 后 34 天内出现更高的回踩低点，期间守住前低，再次满足 B。两行重合只算一次，不自动加仓。');
 lines.push('','纯指数 1% 档，固定今日已见高低并随试算价扩展。上下各试算 1%，每 0.05% 扣 1 分。80 分起提示，分数不代表胜率。','',
 ' **V2 三日广度 '+b.status+'** · 有效报价 '+b.count+'/'+pool.length+' · 对照 '+(b.base||b.ref)+(b.n?' · 上涨 '+b.up+'/'+b.n+'（'+(100*b.up/b.n).toFixed(2)+'%）':''),
 '', '悠悠在售价采集 '+b.start+' 至 '+b.end+'（北京时间），单品源更新时间未知。至少 500 对且上涨占比 ≥55% 通过。');
 lines.push('', '广度只核验当前买点，卖出不受限制。盘中信号可撤回。以下仓位及交易记录仅属原策略。','','---','','');
 return lines.join('\n');
}
module.exports={perspectives,sample,radar,compare,report};
