'use strict';
const C=require('./engine'),fs=require('node:fs'),pool=require('./breadth-pool.json');
const id=require('node:crypto').createHash('sha256').update(JSON.stringify(pool)).digest('hex');
function radar(h,b){
 const hits=new Map();
 for(let i=0;i<=20;i++)for(const dir of i?[1,-1]:[1]){
  const bp=i*5*dir,close=b.close*(1+bp/10000);
  const bar={...b,close,high:Math.max(close,b.high),low:Math.min(close,b.low)};
  for(const e of C.replay([...h,bar],1).signals){
   const key=e.rule+e.sign;
   if(!hits.has(key))hits.set(key,{rule:e.rule,sign:e.sign,reason:e.reason,bp,close,score:100-i});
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
function report({hits,breadth:b}){
 const lines=['## '+(hits.length?'建议手动复核 Firepulse':'暂未接近买卖点')];
 for(const x of hits)lines.push('- '+x.rule+(x.sign>0?' 买入':' 卖出或减仓')+' · '+x.score+' 分 · '+(x.bp?'试算至 '+x.close.toFixed(2)+'（'+(x.bp/100).toFixed(2)+'%）':'现价已触发')+' · '+x.reason);
 lines.push('','纯指数 1% 档，固定今日已见高低并随试算价扩展。上下各试算 1%，每 0.05% 扣 1 分。80 分起提示，分数不代表胜率。','',
 ' **V2 三日广度 '+b.status+'** · 有效报价 '+b.count+'/'+pool.length+' · 对照 '+(b.base||b.ref)+(b.n?' · 上涨 '+b.up+'/'+b.n+'（'+(100*b.up/b.n).toFixed(2)+'%）':''),
 '', '悠悠在售价采集 '+b.start+' 至 '+b.end+'（北京时间），单品源更新时间未知。至少 500 对且上涨占比 ≥55% 通过。');
 const buy=hits.some(x=>x.sign>0&&!x.bp);
 lines.push('', 'V2 沿用纯指数模拟仓位，'+(buy?(b.pass===null?'买点待核验':b.pass?'买点通过广度筛选':'买点被广度过滤'):'当前无新增买点')+'。卖出不受广度限制。盘中信号可撤回。','','---','','');
 return lines.join('\n');
}
module.exports={sample,radar,compare,report};
