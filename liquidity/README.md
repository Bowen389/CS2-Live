# 悠悠有品流动性观察 V0.2

[最新报告](latest.md) · [运行记录](https://github.com/Bowen389/CS2-Live/actions/workflows/liquidity.yml)

北京时间每小时27、57分计划采集，Actions 可能延迟，检查报告时间。每轮约69次请求。优先 LIQUIDITY_TOKEN，回退 CSQAQ_TOKEN，绑定出口，与指数任务串行。ENABLE_LIQUIDITY=false 单独暂停，ENABLE_SCAN=false 同时暂停。仅 Actions 摘要和报告，无私信或交易。

首轮从原816件中筛在售价至少50元，按在售数量降序取前50并固定。它们不代表实际持仓、成交量或买一深度。批量在售时延未知，详情时间无时区时按北京时间，超过30分钟或倒挂等异常不纳入。比较24到36分钟前最接近30分钟的快照，单品时间必须前进。在售至少500对才计算下跌占比。可比重点至少40件，其中至少30%求购价跌幅≥1%且折价扩大≥0.8个百分点时提示集中走弱。求购量再降≥20%标价量齐退。零求购单列核查。折价为1减求购价除以在售价。仅为待验证阈值。

每日 JSONL 保存原始快照，按北京时间切日。进入 liquidity 运行 node run.js --test 自检。手动运行工作流也会写入历史。数据源见 https://docs.csqaq.com/api-283470032 和 https://docs.csqaq.com/api-187131780 。
