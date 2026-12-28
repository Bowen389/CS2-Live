'use strict';
// Standalone local scheduler. No git, uploads, or HTTP listener.
const {run}=require('./scan'),C=require('./engine');
const fs=require('node:fs'),path=require('node:path');
const halfHour=30*60*1000;
function nextDelay(now){
  let wait=halfHour-((now+23*60000)%halfHour);
  if(wait<5000)wait+=halfHour;
  return wait;
}
function status(s){
  const dir=path.join(__dirname,'out');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'local-status.txt'),C.cn(Date.now())+' UTC+8\n'+s+'\n');
}
async function watch(){
  if(!process.env.FIREPULSE_API_KEY?.trim()){
    console.error('缺少 FIREPULSE_API_KEY。请在已绑定出口 IP 的设备上设置临时环境变量。');
    process.exitCode=1;return;
  }
  for(;;){
    try{
      await run('live');status('本次已更新。请以报告中的行情时间为准。');
      console.log('报告已更新',path.join(__dirname,'out','index.html'));
    }catch(e){
      const msg='本次未更新，旧报告不代表当前行情。'+e.message;
      console.error(msg);status('本次未更新，旧报告不代表当前行情。请查看终端提示。');
    }
    const now=Date.now(),wait=nextDelay(now);
    console.log('下次尝试时间（北京）',C.cn(now+wait),'，按 Ctrl+C 停止。');
    await new Promise(resolve=>setTimeout(resolve,wait));
  }
}
if(require.main===module)watch().catch(()=>{console.error('本地扫描停止，请检查运行目录和写入权限。');process.exitCode=1;});
module.exports={nextDelay};
