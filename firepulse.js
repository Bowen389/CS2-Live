'use strict';
const C=require('./engine');
const {check}=C;
const base='https://open.firepulse.com.cn/open/v1/';
// Only emit fixed classifications. Never log payloads, request headers, credentials or addresses.
function responseError(status,payload,raw){
  const kind=payload && typeof payload==='object'?'JSON':/<(?:!doctype\s+)?html/i.test(raw)?'HTML':'其他格式';
  const message=kind==='JSON'?[payload.reason,payload.message,payload.msg,payload.error,payload.detail,payload.data?.message].filter(x=>typeof x==='string').join(' '):String(raw).slice(0,2048);
  let reason='接口拒绝或响应无效，未能确认具体原因';
  if(/白名单|白名單|allow[\s_-]?list|white[\s_-]?list|ip.{0,20}(不在|未绑定|未配置|未授权|未设置|不匹配|限制|不允许|无权|不合法|not allowed|not authorized|not permitted|denied|mismatch)|ip[\s_-]?(forbidden|unbound|invalid|restricted|unauthorized)/i.test(message))
    reason='服务端明确提示 IP 限制，检查 Firepulse API 管理中的出口 IP 白名单';
  else if(/已过期|过期|expired/i.test(message))
    reason='服务端提示凭据过期，请在 Firepulse 重新核对令牌有效期';
  else if(/无效.{0,8}(令牌|密钥)|令牌|密钥|api[\s_-]?key|invalid[\s_-]?token|token.{0,16}(invalid|无效|错误|不存在)|unauthenticated/i.test(message))
    reason='服务端提示令牌或密钥问题，请核对 Firepulse 令牌及权限';
  else if(/rate[\s_-]?limit|too many|频率|限流|配额/i.test(message)||status===429)
    reason='服务端提示频率或配额限制';
  else if(/无权限|没有权限|接口未授权|权限不足|permission denied|insufficient permissions/i.test(message))
    reason='服务端提示接口权限不足';
  else if(kind==='HTML')
    reason='收到网页而非 API 的 JSON 响应，无法据此认定密钥或白名单有误';
  return new Error('[Firepulse] HTTP '+status+' · '+kind+' · '+reason);
}
async function post(path,body){
  const key=process.env.FIREPULSE_API_KEY?.trim();
  check(key,'缺少 FIREPULSE_API_KEY。离线可运行 node scan.js demo');
  check(/^[\x21-\x7e]+$/.test(key),'密钥含空格或非英文可见字符，请检查是否误填了说明或多行文本');
  let res;
  try {
    res=await fetch(base+path,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{'Api-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)
    });
  } catch {
    throw new Error('[Firepulse] 请求未取得 HTTP 响应，请检查网络与服务状态');
  }
  const raw=await res.text();
  let x;
  try { x=JSON.parse(raw); } catch { throw responseError(res.status,null,raw); }
  if(!res.ok||![0,200,'0','200'].includes(x?.code)||!x?.data)
    throw responseError(res.status,x,raw);
  return x.data;
}
function fromHome(data){
  const x=data?.indexBasicInfo;
  check(x,'缺少 indexBasicInfo');
  const q={index_id:C.value(x.id),asof:C.cn(C.clock(x.latest_time))+'+08:00',
           price:C.value(x.current_index),high:C.value(x.max_index),low:C.value(x.min_index),
           previous_close:C.value(x.previous_day_index)};
  C.quote(q);return q; // 首页涨跌家数不代替三日广度
}
function kDay(v){
  const s=String(v).replaceAll('/','-');
  if(/^\d{4}-\d\d-\d\d$/.test(s))return C.plus(s,0);
  if(/^\d{8}$/.test(s))return C.plus(s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6),0);
  return C.cn(C.clock(s)).slice(0,10);
}
function decode(x,layout){
  check(x&&typeof x==='object','日线非对象');
  let date,high,low,close;
  if(Array.isArray(x)){
    check(layout,'未指定 K 线字段顺序');
    date=x[0];[high,low,close]=layout.map(i=>x[i]);
  }else{
    date=x.date??x.time??x.timestamp??x.day??x.latest_time;
    high=x.high??x.high_index??x.max_index;
    low=x.low??x.low_index??x.min_index;
    close=x.close??x.close_index??x.current_index;
  }
  return C.bar({date:kDay(date),high,low,close});
}
function reconcile(h,q,rows){
  const {b,y}=C.quote(q),last=h.at(-1);
  check(last.date<b.date,'历史缓存包含当日或未来日期');
  if(C.plus(last.date)===b.date){
    check(Math.abs(last.close-y)<=.011,'缓存昨收不一致，停止输出');
    return h;
  }
  check(Array.isArray(rows)&&rows.length>=4,'没有足够的已收日线来补档');
  const possibilities=Array.isArray(rows[0])?[[2,3,4],[3,4,2],[4,3,2],[3,2,4]]:[null];
  const results=new Map();
  for(const order of possibilities){
    try{
      const days=new Map();
      for(const row of rows){
        const x=decode(row,order);
        check(!days.has(x.date)&&x.date<=b.date,'日期重复或未来日期');
        days.set(x.date,x);
      }
      for(const old of h.slice(-3)){
        const n=days.get(old.date);
        check(n&&['high','low','close'].every(k=>Math.abs(old[k]-n[k])<=.011),'对照日不吻合');
      }
      const delta=[];
      for(let d=C.plus(last.date);d<b.date;d=C.plus(d)){
        check(days.has(d),'日线有缺口');delta.push(days.get(d));
      }
      check(delta.length&&Math.abs(delta.at(-1).close-y)<=.011,'昨收不吻合');
      results.set(JSON.stringify(delta),delta);
    }catch{ /* 拒绝无法证实的字段排列 */ }
  }
  check(results.size===1,'K 线未通过唯一性、连续性、三天高低收和昨收核验。请核对日线参数或手工追加已收日线');
  return C.verified([...h,...results.values().next().value]);
}
async function live(h){
  const q=fromHome(await post('homepage/large_cap',{}));
  const {b}=C.quote(q,Date.now());
  let raw;
  if(C.plus(h.at(-1).date)<b.date){
    await new Promise(resolve=>setTimeout(resolve,1600));
    const type=C.value(process.env.FIREPULSE_DATE_TYPE||'1');
    const range=C.value(process.env.FIREPULSE_DATE_RANGE||'1');
    raw=await post('category/k/data',{category_id:11,date_type:type,date_range:range});
  }
  const rows=reconcile(h,q,raw);
  C.quote(q,Date.now());
  return {rows,q};
}
module.exports={fromHome,reconcile,live,responseError};
