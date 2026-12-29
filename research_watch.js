'use strict';
// Sidecar only. Rebuild from closed bars plus exactly one provisional bar.
const C=require('./engine');
const ratios=[.236,.382,.5,.618],fmt=x=>x.toFixed(2);
function watch(h,signals,breadth=null){
 const buys=new Set(signals.filter(x=>x.scope==='flat'&&x.rule==='B').map(x=>x.date));
 const p=h.map(x=>x.close),last=h.length-1,E={},seenD=new Set(),seenB=new Set();
 for(const n of [12,20,144,169]){
  let v=p[0]; E[n]=p.map(x=>v+=2/(n+1)*(x-v));
 }
 let a=null,d=null,b=null,leg=null,score=null;
 const history=[];
 function add(i,type){history.push({date:h[i].date,type})}
 for(let i=169;i<=last;i++){
  const x=h[i],price=p[i];
  if(b?.status==='等待突破'){
   if(price<b.floor)b.status='跌破回踩低点';
   else if(price>b.high)b.status='突破前高';
   else if(i-b.i>=7)b.status='突破超时';
   if(b.status!=='等待突破'){b.end=x.date;add(i,b.status)}
  }
  if(d?.status==='等待 B2'&&(price<d.low||i-d.i>8))d.status=price<d.low?'支撑失守':'等待超时';
  if(a!==null&&i-a>=3&&i-a<=34){
   let t=a+1;
   for(let j=t+1;j<i;j++)if(h[j].high>=h[t].high)t=j;
   const H=h[t].high,base=p[a],levels=ratios.map(f=>H-f*(H-base));
   let k=t+1;
   for(let j=k+1;j<=i;j++)if(h[j].low<=h[k].low)k=j;
   const L=h[k].low,depth=H>base?(H-L)/(H-base):null;
   if(i===last&&H>base)leg={anchor:h[a].date,base,peak:h[t].date,H,levels,depth,L};
   if(H>=base*1.06){
    const matches=[];
    for(const u of levels)for(const n of [144,169]){
     const v=E[n][i-1],high=Math.max(u,v),low=Math.min(u,v);
     if(high/low<=1.005&&p[i-1]>=high&&x.low<=low*1.005)matches.push({high,low});
    }
    if(matches.length&&!seenD.has(t)){
     seenD.add(t);
     const zone=matches.sort((l,r)=>r.high-l.high)[0];
     d={i,a,t,date:x.date,...zone,status:price>=zone.high?'等待 B2':'未收回',inside:x.low<=zone.high};
     add(i,price>=zone.high?'D':'D 未收回');
    }
    const trend=(E[12][i]>E[20][i]&&E[20][i]>E[20][i-3])||
     [144,169].every(n=>E[n][i]>E[n][i-7]&&price>E[n][i]&&p[i-1]>E[n][i-1]);
    const cycle=k-t>=2&&k-t<=8,mom=price>Math.max(h[i-1].high,h[i-2].high)&&price>p[i-3];
    const right=k<i&&x.low>L&&L>base&&i-k<=8;
    if(i===last){
     const parts={趋势:20*trend,周期:10*cycle,动量:15*mom,
      斐波:20*levels.some(u=>Math.abs(u/L-1)<=.005),
      Vegas:20*[144,169].some(n=>Math.abs(E[n][k]/L-1)<=.005)};
     const subtotal=Object.values(parts).reduce((sum,y)=>sum+y,0);
     score={parts,subtotal,breadth:breadth==null?null:15*Number(breadth),
      total:breadth==null?null:subtotal+15*Number(breadth),eligible:right&&mom};
    }
    if(!seenB.has(t)&&right&&trend&&cycle&&mom&&depth>=.236&&depth<=.618&&
       price>E[12][i]&&price<1.06*E[12][i]&&price<1.10*p[i-7]){
     seenB.add(t);
     const link=d?.status==='等待 B2'&&d.a===a&&d.t===t&&i>d.i&&i-d.i<=8;
     b={i,date:x.date,high:H,floor:L,from:link?d.date:null,status:'等待突破',until:C.plus(x.date,7)};
     if(link)d.status='已衔接 B2';
     add(i,'B2');
    }
   }
  }
  if(buys.has(x.date))a=i;
 }
 const date=h[last].date,now=history.filter(e=>e.date===date).map(e=>e.type);
 if(d&&last-d.i>15)d=null;
 if(b&&last-b.i>7)b=null;
 return {date,now,d,b,leg,score,vegas:[E[144][last],E[169][last]],history};
}
function report({now,d,b,leg,score:s,vegas,date}){
 const lines=['## 研究观察区 · 不改变 AB 仓位','',
  '**'+date+' 盘中试算 · '+(now.join('、')||'暂无新增研究信号')+'**','',
  '| 阶段 | 当前进度 |','|---|---|',
  '| D 支撑 | '+(d?d.date+' '+(d.inside?'触及':'靠近')+' '+fmt(d.low)+'～'+fmt(d.high)+' · '+d.status:'近期未触发')+' |',
  '| B2 浅回调 | '+(b?b.date+' · '+(b.from?'衔接 '+b.from+' 的 D':'独立 B2'):'近期未触发')+' |',
  '| D → B2 → 突破 | '+(b?.from?(b.status==='突破前高'?'3/3':b.status==='等待突破'?'2/3':'已取消'):d?.status==='等待 B2'?'1/3':'未衔接')+' |'];
 if(b)lines.push('',(b.end||'截至 '+b.until)+' · '+b.status+'。B2 次日起 7 天内收盘高于 '+fmt(b.high)+' 确认，先收低于 '+fmt(b.floor)+' 取消。');
 lines.push('','**Vegas 144 / 169**　'+vegas.map(fmt).join(' / '));
 if(leg)lines.push('', 'B 锚点 '+leg.anchor+'（'+fmt(leg.base)+'）→ 截至昨日峰值 '+leg.peak+'（'+fmt(leg.H)+'）。',
  '', '斐波那契回撤位　'+leg.levels.map((v,i)=>(ratios[i]*100).toFixed(1)+'% '+fmt(v)).join(' · '));
 else lines.push('','暂无有效 B 波段锚点。');
 if(s)lines.push('', '**多理论共振**　'+(s.total==null?s.subtotal+'/85 价格分，广度待核验':s.total+'/100')+' · '+(s.eligible?'具备评分结构':'仅展示分项，结构未就绪'),
  '',Object.entries(s.parts).map(([k,v])=>k+' '+v).join(' · ')+' · 广度 '+(s.breadth??'未知'));
 else lines.push('','未满足评分波段条件，暂停计分。');
 lines.push('','今日信号可撤回。共振分与上方的距离分独立，均不代表胜率。D 使用昨日均线，评分使用回踩低点当日均线。','','---','','');
 return lines.join('\n');
}
module.exports={watch,report};
