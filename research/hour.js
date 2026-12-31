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
const fs=require('fs'),C=require('../engine')
async function run(){
 await request('sys/bind_local_ip','POST')
 for(const kind of ['4hour','1hour','4h','1h']){
  await pause(2200)
  try{
   const data=await request('sub/kline?id=1&type='+kind)
   if(!Array.isArray(data)||data.length<2){console.log(kind,'no bars');continue}
   const a=data.map(x=>[C.clock(x.t),+x.h,+x.l,+x.c]).sort((a,b)=>a[0]-b[0])
   const step=a[1][0]-a[0][0]
   console.log(kind,a.length,step,C.cn(a[0][0]),C.cn(a.at(-1)[0]))
   if(![14400000,3600000].includes(step)||a.some(([t,h,l,c],i)=>!(h>=c&&c>=l&&l>0)||i&&t-a[i-1][0]!==step))continue
   fs.writeFileSync('research/hour.json',JSON.stringify(a))
   return
  }catch(e){console.log(kind,e.message.slice(0,100))}
 }
 throw Error('No continuous intraday data')
}
run()
