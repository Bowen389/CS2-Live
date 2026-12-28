'use strict';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function request(path,method='GET'){
 const token=process.env.CSQAQ_TOKEN?.trim();
 if(!token)throw Error('缺少 CSQAQ_TOKEN');
 const r=await fetch('https://api.csqaq.com/api/v1/'+path,{method,redirect:'error',headers:{ApiToken:token},signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error(path+' HTTP '+r.status);
 const x=await r.json().catch(()=>null);
 if(!x||+x.code!==200)throw Error(path+' code '+Number(x?.code));
 return x.data;
}
async function collect(){
 await request('sys/bind_local_ip','POST');
 console.log('CSQAQ 已绑定本轮出口');
 await pause(1600);
 const k=await request('sub/kline?id=1&type=1day');
 await pause(1600);
 const info=await request('sub_data?id=1&type=daily');
 return {k,info};
}
function shape(x,depth=0){
 if(depth>3)return typeof x;
 if(Array.isArray(x))return [x.length,shape(x.at(-1),depth+1)];
 if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).filter(k=>/^[A-Za-z_]{1,30}$/.test(k)).slice(0,35).map(k=>[k,shape(x[k],depth+1)]));
 return typeof x;
}
if(require.main===module)collect().then(x=>console.log('CSQAQ schema',JSON.stringify(shape(x)))).catch(e=>{console.error('CSQAQ 获取失败',e.message.slice(0,80));process.exitCode=1});
module.exports={collect,shape};
