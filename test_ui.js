// 验证内嵌引擎和全部交互入口的计算、文本与图形标记。无需浏览器或网络。
'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),C=require('./engine'),fs=require('node:fs');
const {dashboard}=require('./scan'),q=require('./examples/afternoon.json');
const h=C.verified(C.csv(fs.readFileSync(__dirname+'/data/confirmed.csv','utf8')));
const html=dashboard(h,q,'历史样本');
const elements={};
for(const m of html.matchAll(/ id="([a-z]+)"/g))elements[m[1]]={click(){this.onclick();}};
const points=[0,1,2,3,4,6,7,8,9,10].map(id=>({dataset:{id}}));
const dom={getElementById:id=>elements[id],querySelectorAll:selector=>selector==='.pick'?points:[]};
const env=vm.createContext({document:dom,window:{scrollTo(){}}});
for(const script of html.matchAll(/<script>([\s\S]+?)<\/script>/g))vm.runInContext(script[1],env);
const e=elements;
function check(x){
  assert.equal(e.err.textContent,'');
  assert.ok(e.hero.innerHTML.includes(x),x);
  assert.ok(e.chart.innerHTML.includes('<svg'));
  assert.ok(!e.chart.innerHTML.includes('NaN'));
}
check('748.44');check('维持 B');check('750.04');
e.risk.click();check('退出 B');check('判断有分歧');
points[4].onclick();check('买入 B');points[5].onclick();check('减仓 A');
e.am.click();check('750.97');
e.pm.click();check('748.44');
e.px.value='680';e.form.onsubmit({preventDefault(){}});
assert.ok(e.err.textContent.includes('必须')&&e.result.hidden);
e.reset.click();e.px.value='749';e.form.onsubmit({preventDefault(){}});
check('749.00');
console.log('通过 • 单文件脚本、走势标记、快照切换、自定义填报、错误拦截和压力情景');
