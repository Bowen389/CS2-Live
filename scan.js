'use strict';
const fs=require('node:fs'),path=require('node:path'),C=require('./engine'),F=require('./firepulse'),L=require('./ledger');
const root=__dirname, file=s=>path.join(root,s), read=s=>fs.readFileSync(file(s),'utf8');
const am=require('./examples/quote.json'),pm=require('./examples/afternoon.json');
const price=x=>x.toFixed(2),pct=x=>(x*100).toFixed(2)+'%';
function write(p,s){
  fs.mkdirSync(path.dirname(p),{recursive:true});
  fs.writeFileSync(p+'.tmp',s);fs.renameSync(p+'.tmp',p);
}
function summary(r,label,update,audit){
  const a=r.levels[0],m=a.raw;
  const lines=['# CS2 综合指数 · 盘中试算','',label+'　｜　北京时间 '+r.local.replace('T',' ')+'　｜　已收日线至 '+r.through,'',
    '**若现在收盘，1% 档为「'+m.text+'」**。'+(m.signals.length?'本条尚未确认。':'当前没有新增买卖信号。'),
    '', '指数 '+price(r.b.close)+'，较昨收 '+pct(r.b.close/r.y-1)+'，日内 '+price(r.b.low)+' 至 '+price(r.b.high)+'。日内进度 '+pct(r.f)+'。','',
    '时间加权情景为 '+price(a.weighted)+'，判断为「'+a.alt+'」。'+(a.same?'两者一致。':'两者有分歧，注意信号撤回。'),''];
  for(const l of r.prior.held)lines.push('- 昨收模拟 '+l.rule+' 仓于 '+l.filled+' 按 '+price(l.px)+' 计入。');
  for(const l of m.held)lines.push('- 若现在收盘，'+l.rule+' 仓的跟踪防线为 '+l.stop.toFixed(3)+'，按模拟入场后的最高收盘计算。');
  for(const x of m.pending)lines.push('- '+x.signal+' '+x.reason+'。若成立，预计 '+x.planned+' 收盘模拟执行。');
  for(const x of m.fills)lines.push('- '+x.signal+' 的'+(x.sign>0?'买入':'退出')+x.rule+' 信号于今日收盘模拟执行。');
  lines.push('',r.v1?'V1 盘中试算为'+r.v1.raw.text:r.reason+'。旧版全历史广度缺失。下表为纯指数，实时广度见顶部。','',update,'',
    '| B 前段门槛 | 现价收盘 | 时间加权 |','|---|---|---|');
  for(const x of r.levels)lines.push('| '+(x.level?x.level+'%':'不限')+' | '+x.raw.text+' | '+x.alt+' |');
  if(audit.length){
    lines.push('','## 日终复核 · 纯指数 1% 档','','| 日线 | 采样数 | 首次提示 | 收盘判断 | 有盘中提示未保留 |','|---|---|---|---|---|');
    for(const x of audit)lines.push('| '+[x.date,x.scans,x.first?x.first.slice(11)+' '+x.firstText:'—',x.final,x.everDifferent?'有':'无'].join(' | ')+' |');
  }
  lines.push('','盘中提示可撤回，时间加权是情景测试。信号次日收盘模拟执行，卖出还需满足七天限制。大盘指数不能直接成交，未连接交易账户。','');
  return lines.join('\n');
}
function dashboard(rows,q,label){
  if(q.source==='CSQAQ'){
    const data=JSON.stringify({history:C.csvOut(rows),q,label}).replaceAll('<','\\u003c');
    return read('page.html').replace('https://firepulse.com.cn/sector/11','https://csqaq.com/').replace('Firepulse 综合指数','CSQAQ 饰品指数')
      .replace(/火脉综合指数历史转录.*?<\/p>/,'仅使用 CSQAQ 指数 1。时间为行情源更新时间。</p>')
      .replace('/*ENGINE*/',()=>read('engine.js')).replace('/*DATA*/null',()=>data);
  }
  const hist=rows.filter(b=>b.date<='2026-12-27');
  const data={history:C.csvOut(rows),q,label,am,pm,samples:C.intraday(hist,C.csv(read('examples/firepulse_4h.csv')))};
  const safe=JSON.stringify(data).replaceAll('<','\\u003c');
  return read('page.html').replace('/*ENGINE*/',()=>read('engine.js')).replace('/*DATA*/null',()=>safe);
}
function manualQuote(text){
  const xs=String(text||'').trim().split(/[\s,，]+/);
  C.check(xs.length===6 && /^\d{4}-\d{2}-\d{2}$/.test(xs[0]) && /^\d{2}:\d{2}(:\d{2})?$/.test(xs[1]),'按顺序输入 北京日期 时间 昨收 日高 日低 现价');
  const [date,time]=xs, [previous_close,high,low,price]=xs.slice(2).map(C.value);
  const q={index_id:11,asof:date+'T'+time+'+08:00',previous_close,high,low,price};
  C.quote(q);return q;
}
async function run(mode,input){
  const h=C.verified(C.csv(read(mode==='manual'?'data/csqaq.csv':'data/confirmed.csv')));
  C.check(['live','demo','read','manual'].includes(mode),'用法 node scan.js demo | live | manual | read <快照.json>');
  const live=mode==='live';
  const {rows,q}=live?await F.live(h):{rows:h,q:mode==='manual'?{...manualQuote(process.env.MANUAL_QUOTE),source:'CSQAQ',index_id:1}:mode==='read'?JSON.parse(fs.readFileSync(input,'utf8')):pm};
  const r=C.scan(rows,q,live?Date.now():undefined);
  const label=live?'API 采样 · 静态报告':mode==='manual'?'手工情景 · 不写入实时日志':mode==='demo'?'历史样本 · 网页读取时间，源时间未知':'本地快照 · 未验证实时性';
  const out=file(live?'out':mode==='demo'?'demo':'offline');
  const html=dashboard(rows,q,label);
  let update='离线试算，未写入正式历史和盘中日志。',audit=[];
  if(live){
    update=L.put(file('logs'),r);
    if(rows.length>h.length)write(file('data/confirmed.csv'),C.csvOut(rows));
    audit=L.audit(file('logs'),rows);
  }
  const md=summary(r,label,update,audit);
  write(path.join(out,'index.html'),html);
  write(path.join(out,'latest.md'),md);
  write(path.join(out,'latest.json'),JSON.stringify({...r,source:label,audit},(k,v)=>k==='events'?undefined:v,2));
  console.log(md);
  if((live||mode==='manual')&&process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
}
if(require.main===module)run(process.argv[2]||'demo',process.argv[3]).catch(e=>{
  const msg='本次未生成信号，历史文件仍为原时间的快照。'+e.message;
  console.error(msg);process.exitCode=1;
});
module.exports={summary,dashboard,manualQuote,run};
