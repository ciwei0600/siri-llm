# Siri-LLM for Shadowrocket

仅维护小火箭。上游为 [SirilLM/siri-llm](https://github.com/SirilLM/siri-llm)，保留 Git 历史、MIT 许可、NOTICE 和原作者署名。

- 手机运行两个 WebView 脚本。问答只向已确认的 HTTPS 网关提交当前问题。设置页由小火箭在 siri-panel.cw-info.top 本地响应。该域名的公网服务只做诊断，拒绝写入，不代理网关。禁止把服务商密钥、对话或图片写进手机持久化存储，禁止错误放行。
- Node.js 22.12+ 的网关使用服务端配置，默认仅监听回环接口。部署在 Quant。公网 siri.cw-info.top 仅转发设备接口与 /setup 安装页，管理入口通过 Tailscale Serve 验证身份。只从 GitHub 按提交下载部署。不要提交真实密钥、私有配置、原始抓包或日志。
- 构建、测试、发布和完整性校验见 [开发说明](docs/DEVELOPMENT.md)。先提交已验证的脚本，随后使用其完整 SHA 生成小火箭模块，再固定模块下载地址。保留 GitHub 固定版。更新版使用 siri.cw-info.top/Siri.LLM.live.sgmodule 与内容哈希脚本，切换 current 前执行 deploy/stage-scripts.sh，保留旧脚本。同步更新 gateway/setup.html 的版本与 ready 检测值。发布后核对远端字节与校验和。设备授权长期有效，撤销和重新签发使旧授权失效。升级仅迁移尚未到期的设备。二维码仅含短时一次性配对码，禁止把设备凭证或模型密钥加入链接。
- 上游同步时复查隐私边界。记录实际修改、测试结果和未覆盖的真机项目。

管理模式用 SIRI_IMAGE_MODEL 选择是否开启绘图。必须同时有手机授权和当前轮明确的绘图意图。仅单轮纯文字可由 GPT 结构化判断后转交图片接口。私网管理页仅保留最近一次设备路由状态 5 分钟，禁止记录内容。避免把绘图工具附加到 Astra 普通对话，不自动重试计费请求。
