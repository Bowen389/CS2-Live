# CS2 综合指数 · 等待首份实时行情

**当前没有经过验证的实时信号。** 这不代表策略判断为空仓或继续持有。

2026 年 12 月 28 日 15:52（北京时间）联调时，GitHub 已检测到仓库密钥。Firepulse 返回 HTTP 403，错误信息指向出口 IP 白名单。未发布当日买卖判断，也未把历史样例写入实时日志。

[查看这次联调](https://github.com/Bowen389/CS2-Live/actions/runs/52251386791)　·　[最新运行记录](https://github.com/Bowen389/CS2-Live/actions/workflows/scan.yml)

- 如有专用固定出口的 GitHub 托管运行器，在 Firepulse 绑定其公网出口 IP，将运行器标签配置为仓库变量 FIREPULSE_RUNNER，然后在 Actions 中留空 quote 运行。
- 使用个人电脑时，按 [项目说明](../README.md) 在 Firepulse 绑定这台电脑所在网络的公网出口 IP，运行 start_scan.cmd。报告会写到电脑上的 out/index.html，不会自动上传到这里。
- 也可以在 Actions 的 quote 输入框填写公开行情进行手工试算。请勿在输入框填写密钥。

首次成功的云端取数会自动替换本页。请以最新一次运行状态及报告内的行情时间为准。

[Firepulse 接入说明](https://doc.firepulse.com.cn/9033050m0)　·　[GitHub 托管运行器网络说明](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
