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
const fs=require('fs'),ids=[23718,6543,11424,13342,9618,11462,1516,11454,11431,13449,9583,9612,235,12248,13257,11437,9725,13470,13538,12720,15487,16498,21710,544,13588,17243,21577,1277,6355,306,46,769,20612,8293,13463,1238,50,21730,12385,12531,19596,13605,13660,136,8337,12598,20479,20680,11461,23902]
async function run(){
 await request('sys/bind_local_ip','POST')
 const Q={}, errors=[]
 async function get(id,key,period){
  await pause(1450)
  try{
   const {timestamp:t,main_data:p}=await request('info/chart','POST',{good_id:String(id),platform:2,key,period:String(period),style:'all_style'})
   if(!t?.length||p?.length!==t.length)throw Error('unaligned '+t?.length+' '+p?.length)
   const a=t.map((x,i)=>[Number(x)*(x<1e11?1000:1),Number(p[i])]).filter(([t])=>t>1e12&&t<2e12).sort((a,b)=>a[0]-b[0])
   if(!a.length)throw Error('timestamp')
   Q[id]??={};Q[id][key+period]=a
   console.log(id,key,period,a.length,new Date(a[0][0]).toISOString(),new Date(a.at(-1)[0]).toISOString())
   return a.length
  }catch(e){errors.push([id,key,period,e.message]);console.log('error',id,key,period,e.message.slice(0,70));return 0}
 }
 let period=0
 for(const n of [30,15,7]){
   if(await get(ids[0],'sell_price',n)>n*3){period=n;break}
 }
 for(const id of ids){
   for(const n of [1095,...(period?[period]:[])]){
    for(const k of ['sell_price','buy_price'])if(!Q[id]?.[k+n])await get(id,k,n)
   }
   if(!Object.keys(Q).length&&errors.length>=8)break
 }
 fs.writeFileSync('research/quotes.json',JSON.stringify({Q,errors,period}))
}
run()

