/* 盘中只试算一根日线。离线 HTML 与命令行共享此引擎。*/
const Cycle=(()=>{
  'use strict';
  const LEVELS=[1,1.5,2,2.1,2.5,3,4,4.5,5,6,0], DAY=86400000, EAST=8*3600000;
  function check(ok,msg){if(!ok)throw new Error(msg);}
  function value(x){
    check(['string','number'].includes(typeof x)&&String(x).trim()&&Number.isFinite(+x),'缺少数值或数值无效');
    return +x;
  }
  function plus(d,n=1){
    const t=Date.parse(d+'T00:00:00Z');
    check(Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d,'无效日期');
    return new Date(t+n*DAY).toISOString().slice(0,10);
  }
  const cn=t=>new Date(t+EAST).toISOString().slice(0,19);
  function clock(x){
    let s=String(x).trim().replaceAll('/','-').replace(' ','T');
    if(/^\d{10}$|^\d{13}$/.test(s))return +s*(s.length===10?1000:1);
    check(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.test(s),'需要完整行情日期和时间');
    plus(s.slice(0,10),0);
    check(+s.slice(11,13)<24,'无效小时');
    if(!/(Z|[+-]\d\d:\d\d)$/.test(s))s+='+08:00';
    const t=Date.parse(s); check(Number.isFinite(t),'行情时间无效');return t;
  }
  function bar(x){
    const {date}=x; plus(date,0);
    const [high,low,close]=[x.high,x.low,x.close].map(value);
    check(low>0&&low<=close&&close<=high,date+' 点位必须位于当日高低之间');
    const b={date,high,low,close};
    if([x.n,x.up].some(v=>v!=null&&v!=='')){
      b.n=value(x.n);b.up=value(x.up);
      check([b.n,b.up].every(Number.isInteger)&&b.n>=b.up&&b.up>=0,'三日广度计数无效');
    }
    return b;
  }
  function csv(text){
    const rows=text.trim().split(/\r?\n/);
    const header=rows.shift().trim().split(',');
    return rows.map(row=>{
      const fields=row.trim().split(',');
      check(fields.length===header.length,'CSV 列数不匹配');
      return Object.fromEntries(header.map((k,i)=>[k,fields[i]]));
    });
  }
  function verified(rows){
    const h=rows.map(bar);
    for(let i=1;i<h.length;i++)check(plus(h[i-1].date)===h[i].date,'日线重复、逆序或断档，请检查 '+h[i].date);
    check(h.length>=169,'至少需要 169 根连续日线');
    return h;
  }
  function csvOut(h){
    return 'date,high,low,close,n,up\n'+h.map(b=>[b.date,b.high,b.low,b.close,b.n??'',b.up??''].join(',')).join('\n')+'\n';
  }
  function quote(q,now){
    check(q.source==='CSQAQ'?+q.index_id===1:+q.index_id===11,'指数来源与编号不符');
    const t=clock(q.asof),local=cn(t),d=local.slice(0,10);
    if(now!==undefined){
      check(cn(now).slice(0,10)===d,'行情不是北京时间当天');
      check(t<=now&&now-t<=900000,'行情来自未来或滞后超过 15 分钟');
    }
    const b=bar({...q,date:d,close:q.price}),y=value(q.previous_close);
    check(y>0,'昨收无效');
    return {t,local,b,y,f:((t+EAST)%DAY)/DAY};
  }

  // 对应原 11 档波段复算程序的两套口径。转折必须等到右边第 2 根，信号标在确认当天。
  function replay(bars,level=1,mode='Index',observe){
    check(LEVELS.includes(level)&&['Index','V1'].includes(mode),'档位或策略名称无效');
    const p=[],hi=[],lo=[],ema={12:[],20:[],144:[],169:[]};
    const turns=[],seen=new Set(),events=[],lots=[];
    let wave=0,uid=0,reduced=false,view;
    const last=a=>a[a.length-1],max=(a,i,j)=>Math.max(...a.slice(i,j));
    for(let i=0;i<bars.length;i++){
      const r=bars[i],d=r.date,price=r.close;
      p.push(price);hi.push(r.high);lo.push(r.low);
      for(const k of [12,20,144,169]){
        const a=ema[k];
        a.push(!i?price:last(a)+2/(k+1)*(price-last(a)));
      }
      if(i>=4){
        const h=hi.slice(-5),l=lo.slice(-5);
        const top=h[2]===Math.max(...h)&&h.filter(x=>x===h[2]).length===1;
        const bot=l[2]===Math.min(...l)&&l.filter(x=>x===l[2]).length===1;
        if(top!==bot){
          const sign=top?1:-1,v=top?h[2]:l[2],point={sign,v,i:i-2};
          if(last(turns)?.sign===sign){
            if(sign*(v-last(turns).v)>0)turns[turns.length-1]=point;
          }else turns.push(point);
        }
      }
      if(i<54)continue;
      if(mode==='V1')check(r.n!==undefined,'缺少 '+d+' 三日广度，V1 暂停');
      const r3=price/p[i-3]-1,accel=price>=1.06*last(ema[12])||price/p[i-7]-1>=.1;
      const ready=!accel&&price>last(ema[12])&&(mode==='Index'||(r.n>=500&&r.up/r.n>=.55));
      const w=lo.slice(-55), j=i-54+w.indexOf(Math.min(...w));
      const deep=1-lo[j]/(j?max(hi,Math.max(0,j-55),j):lo[j])>=.15;
      const hi5=max(hi,i-5,i),hi2=max(hi,i-2,i);
      const repair=ready&&deep&&i-j>=2&&i-j<=34&&price>hi5&&r3>=.02;
      const long=i>=168&&[144,169].every(k=>ema[k][i]>ema[k][i-7]&&price>ema[k][i]&&p[i-1]>ema[k][i-1]);
      const trend=long||(last(ema[12])>last(ema[20])&&last(ema[20])>ema[20][i-3]);
      const end=turns.length-(last(turns)?.sign===1?1:0);
      let pull=false,ext=null,k=null,c=null,leg=null,retrace=null;
      if(end>=3){
        const a=turns[end-3].v,b=turns[end-2].v;
        c=turns[end-1].v;k=turns[end-1].i;
        if(b>a){leg=b/a-1;retrace=(b-c)/(b-a);}
        if(b>a&&b>=a*(1+level/100)&&c>a){
          if(b>=a*1.06)ext=c+1.618*(b-a);
          pull=ready&&trend&&i-k>=2&&i-k<=8&&Math.min(...lo.slice(k))>=c&&
               retrace>=.236&&retrace<=.786&&price>hi2&&r3>0;
        }
      }
      // Read-only observations before position, pending order and duplicate filters.
      if(observe)observe({i,j,k,c,repair,pull,hi2,trend,accel});
      let busy=false;
      for(const q of [...lots]){
        if(q.due===i){q.sale.fill=d;lots.splice(lots.indexOf(q),1);busy=true;}
        else if(q.buy===i){q.px=q.peak=price;q.entry.fill=d;busy=true;}
        else q.peak=Math.max(q.peak,price);
      }
      if(!lots.length)reduced=false;
      function sell(q,reason){
        q.due=Math.max(i+1,q.buy+7);
        q.sale={id:q.id,wave,rule:q.rule,sign:-1,signal:d,fill:'',planned:plus(d,q.due-i),reason};
        events.push(q.sale);
      }
      const open=lots.filter(q=>q.due===null);
      let exit=false;
      for(const q of open){
        const age=i-q.buy;
        q.stop=Math.max(q.floor,q.peak*(q.peak>=1.10*q.px ? .96 : .94));
        let reason='';
        if(price<=q.stop)reason='跌至跟踪防线';
        else if(price<last(ema[12])&&r3<0)reason='跌破 EMA12 且三日涨幅转负';
        else if(age>=13&&price<q.px*1.005/(.995*.975))reason='满 13 天未覆盖模型成本';
        else if(age>=54)reason='已持有 54 天';
        if(reason){sell(q,reason);exit=true;}
      }
      if(!exit&&open.length===2&&price>=open[0].px*1.10&&
         (accel||(ext!==null&&price>=ext&&k===open[1].key))){
        sell(open[0],accel?'两批持有且涨速触发减仓':'达到延伸位，减第一批');reduced=exit=true;
      }
      const blocked=busy||reduced||exit||lots.some(q=>q.due!==null);
      if(i===bars.length-1)view={
        ema12:last(ema[12]),ema20:last(ema[20]),ema144:last(ema[144]),ema169:last(ema[169]),
        hi2,hi5,r3,accel,leg,retrace,long,trend,ready,blocked,pull,repair,ext,
        momentumLine:Math.min(ema[12][i-1],p[i-3])
      };
      if(blocked)continue;
      let rule,key,floor;
      if(pull&&!seen.has('B'+k)&&(!lots.length||
          (lots.length===1&&lots[0].rule==='A'&&k>lots[0].buy&&price>lots[0].px))){
        rule='B';key=k;floor=c;
      }else if(repair&&!lots.length&&!seen.has('A'+j)){rule='A';key=j;floor=lo[j];}
      else continue;
      if(!lots.length)wave++;
      seen.add(rule+key);
      const entry={id:++uid,wave,rule,sign:1,signal:d,fill:'',planned:plus(d),reason:rule==='A'?'深跌修复':'回踩后再起'};
      events.push(entry);
      lots.push({id:uid,rule,key,buy:i+1,due:null,floor,entry});
    }
    const date=last(bars).date;
    const held=lots.filter(q=>q.px!=null).map(q=>({
      rule:q.rule,filled:q.entry.fill,px:q.px,peak:q.peak,stop:q.stop,exitDue:q.sale?.planned??null
    }));
    const signals=events.filter(e=>e.signal===date),fills=events.filter(e=>e.fill===date),pending=events.filter(e=>!e.fill);
    const text=signals.length?signals.map(e=>e.sign>0?'买入 '+e.rule:
      (e.reason.includes('减')?'减仓 ':'退出 ')+e.rule).join('、'):
      fills.length?'模拟执行到期':pending.length?'等待执行':held.length?'维持 '+held.map(q=>q.rule).join('+'):'空仓观察';
    return {date,text,held,signals,fills,pending,view,events};
  }
  function compare(h,b,y,f,level=1,mode='Index'){
    check(h.length>0&&plus(h.at(-1).date)===b.date,'须有截至昨日的连续日线，不得用盘中快照补齐');
    check(Math.abs(h.at(-1).close-y)<=.011,'行情昨收不匹配，请核对指数、日界和数据');
    check(f>=0&&f<=1,'时间比例无效');
    const raw=replay([...h,b],level,mode);
    const weighted=y+f*(b.close-y);
    const test={...b,close:weighted,high:Math.max(b.high,weighted),low:Math.min(b.low,weighted)};
    const alt=replay([...h,test],level,mode);
    return {raw,weighted,alt:alt.text,same:raw.text===alt.text};
  }
  function scan(rows,q,now){
    const {t,local,b,y,f}=quote(q,now);
    const h=verified(rows.filter(v=>v.date<b.date));
    if(now!==undefined)check(rows.length===h.length,'已收日线中包含当日或未来数据');
    const levels=LEVELS.map(level=>({level,...compare(h,b,y,f,level)}));
    const missing=h.slice(54).find(v=>v.n===undefined)||(b.n===undefined?b:null);
    const v1=missing?null:compare(h,b,y,f,1,'V1');
    const reason=missing?'自 '+missing.date+' 起存在三日广度缺口，V1 暂停':'';
    const prior=replay(h,1);
    return {t,local,b,y,f,levels,v1,reason,prior,through:h.at(-1).date,count:h.length};
  }
  function intraday(rows,fourHour){
    const result=[];
    for(const d of new Set(fourHour.map(x=>x.date))){
      const h=verified(rows.filter(x=>x.date<d));
      let high=0,low=Infinity;
      const parts=fourHour.filter(x=>x.date===d);
      check(parts.length===6,'需要完整六段四小时线');
      for(let i=0;i<6;i++){
        const x=parts[i],end=(i+1)*4;
        check(value(x.start)===4*i,'四小时线不连续');
        const k=bar(x);
        high=Math.max(high,k.high);low=Math.min(low,k.low);
        const b={date:d,high,low,close:k.close};
        const r=compare(h,b,h.at(-1).close,end/24);
        result.push({...b,end,raw:r.raw.text,alt:r.alt,weighted:r.weighted,hi2:r.raw.view.hi2});
      }
      const final=rows.find(x=>x.date===d);
      if(final)check(['high','low','close'].every(k=>+final[k]===result.at(-1)[k]),d+' 与日线不一致');
    }
    return result;
  }
  return {LEVELS,DAY,EAST,check,value,plus,cn,clock,bar,csv,csvOut,verified,quote,replay,compare,scan,intraday};
})();
if(typeof module!=='undefined')module.exports=Cycle;
