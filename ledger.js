'use strict';
const C=require('./engine'),fs=require('node:fs'),path=require('node:path');
function put(dir,r){
  const {b,f,y,local,levels}=r;
  const row={local,high:b.high,low:b.low,price:b.close,previous_close:y,fraction:f,
    weighted:levels[0].weighted,alerts:levels.map(x=>[x.level,x.raw.text,x.alt]),v1:r.v1?.raw.text??null};
  const fname=path.join(dir,r.b.date+'.jsonl');
  fs.mkdirSync(dir,{recursive:true});
  const data=fs.existsSync(fname)?fs.readFileSync(fname,'utf8').trim().split('\n').map(JSON.parse):[];
  const old=data.at(-1);
  if(old){
    if(JSON.stringify(row)===JSON.stringify(old))return '相同快照，无需追加';
    C.check(old.local<row.local,'行情时间倒退或同一时间有矛盾报价');
    C.check(row.high>=old.high&&row.low<=old.low&&row.previous_close===old.previous_close,'日内极值回退或昨收被修订');
  }
  fs.appendFileSync(fname,JSON.stringify(row)+'\n');
  return old&&old.alerts[0][1]!==row.alerts[0][1]?old.alerts[0][1]+' → '+row.alerts[0][1]:'已记录';
}
function audit(dir,h){
  if(!fs.existsSync(dir))return [];
  const records=[];
  const days=fs.readdirSync(dir).filter(k=>/^\d{4}-\d\d-\d\d\.jsonl$/.test(k)).sort().slice(-31);
  for(const day of days){
    const d=day.slice(0,10),i=h.findIndex(b=>b.date===d);
    if(i<169)continue;
    const points=fs.readFileSync(path.join(dir,day),'utf8').trim().split('\n').map(JSON.parse);
    const final=C.replay(h.slice(0,i+1),1).text;
    const signals=points.filter(x=>/买入|退出|减仓/.test(x.alerts[0][1]));
    records.push({date:d,scans:points.length,first:signals[0]?.local??null,firstText:signals[0]?.alerts[0][1]??null,
      final,everDifferent:signals.some(x=>x.alerts[0][1]!==final)});
  }
  return records;
}
module.exports={put,audit};
