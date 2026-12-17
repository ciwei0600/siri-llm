# 小火箭版构建与验证

Node.js 22.12+。esbuild 构建两个小火箭脚本，并将锁定版本的 qrcode-generator 打包为 gateway/qr.generated.mjs。服务器无需安装 npm 包。

```sh
npm ci --ignore-scripts --registry=https://registry.npmjs.org
npm audit --registry=https://registry.npmjs.org
npm run build
npm test
git diff --check
```

上游协议、字节处理、模型格式和真实样本测试继续保留。废弃的客户端、旧网页设置、代理库、手机存储和异常放行测试随对应实现移除。新增集成测试直接运行 dist，使用内存模拟小火箭 API、本地 Node 网关和合成模型响应，覆盖密钥隔离、身份检查、消息最小化、缓存、绘图和错误处理。四项样本对照测试读取自备脱敏样本，缺失时跳过。不要提交样本。

## 固定版与更新版发布

1. 先在任务分支提交已验证的源码和两份 dist 成品。运行 `node release.mjs "$(git rev-parse HEAD)"`。生成器要求完整提交并对照 Git 对象验证脚本与版本。
2. 运行 `shasum -a 256 -c SHA256SUMS`。检查 `Siri.LLM.shadowrocket.sgmodule` 中两个脚本均指向本仓库的固定提交，校对版本和 UTC 时间。检查 deploy/Siri.LLM.live.sgmodule 使用相同的脚本内容和带 SHA-256 的地址，通过 node --test test/update-module.test.mjs 后提交两份模块和清单。
3. 将模块提交的完整 SHA 写入中英文 README 固定版链接。gateway/setup.html 始终使用更新版固定地址，同步更新版本号及检测值。推送 main 后由服务器从 GitHub 下载，运行 deploy/stage-scripts.sh 将已核验的脚本放入 /var/www/siri-llm/scripts，成功后才能切换 current。保留旧哈希文件供尚未更新的模块使用。更新版由 Nginx 直接提供，不允许条件请求沿用旧模块。核验两种模块和各自的脚本。
4. 真机验收需验证小火箭 WebView 安全随机数、本地域名响应、网关身份与连通性、Siri 呈现、主动关闭和失联情形。手机脚本无法控制客户端未执行脚本的路径。

历史报告和哈希仅对应 [v1.7.0](https://github.com/SirilLM/siri-llm/tree/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18)。核对当前版本请使用仓库根目录清单。

## 部署双入口网关

本实例运行在 Quant。公网 Nginx 和私网 Tailscale Serve 都连接本机 127.0.0.1:8787。只在可信单用户服务器运行，其他本机进程也能访问回环接口。

1. 独立部署时搜索 `siri.cw-info.top` 和 `siri-panel.cw-info.top`，同步更换 src、gateway、测试和 deploy 内的域名。按上文重新构建，核对发布脚本及模块中的仓库地址。设备凭证绑定单一 HTTPS 源，不能直接改用其他域名。
2. 服务器按已验证的完整 GitHub 提交下载到 `/opt/siri-llm/releases/<sha>`，校验清单及源码后切换 `/opt/siri-llm/current` 软链接。按 [systemd 单元](../deploy/siri-gateway.service) 安装校验过的 Node.js 运行时，或调整 ExecStart。安装该单元并执行 daemon-reload。
3. 在仓库外创建 root 专用的 `/etc/siri-llm/runtime.env`，权限 0600。设置 `SIRI_ACCESS_USER` 为允许的私网登录名，`SIRI_ADMIN_ORIGIN` 为私网 HTTPS 源（含非标准端口，不带末尾斜杠），`PORT=8787`，`SIRI_HISTORY_SECONDS=0`。启动并启用服务。systemd 提供 0700 的状态目录。管理模式忽略环境中的模型设置，模型密钥以明文写入该目录内的 0600 文件，需保护主机和备份。
4. 检查已有 Serve 配置，使用空闲的管理端口，例如 `tailscale serve --bg --https=9443 http://127.0.0.1:8787`。限制私网访问策略，禁止 Funnel。管理端校验登录名、Host、写操作来源和页面令牌。
5. 域名解析到部署主机后，使用 [HTTP 配置](../deploy/http.conf) 和 webroot 获取证书，配置续期及续期后重载。安装 [HTTPS 配置](../deploy/https.conf)，每次先用 `nginx -t` 验证再重载。保留路径白名单、身份头清除和公网标记。公网新增 GET /setup 引导页和 POST /siri/pair 兑换接口。配对码摘要仅在内存中保留 5 分钟，重启后失效。不要公开管理页、回环端口或打开请求体日志。
6. 为独立的设置域名配置 CNAME 指向网关域名。先安装 [设置域名 HTTP 配置](../deploy/panel-http.conf) 并通过 webroot 签发独立证书，再安装 [设置域名 HTTPS 配置](../deploy/panel-https.conf)。每次检查后重载。公网 GET /ready 必须返回 inactive，根路径返回带 #inactive 的重定向，写入请求必须拒绝。正常模块在手机本地对 /ready 返回 ready-版本号，设置页由本机响应。安装页用不携带凭证的请求检查模块，跨域读取只放行安装页来源。
7. 核对服务状态、提交、TLS、私网管理页。公网根目录、管理路径和无设备授权的状态请求均应返回 403。首次空实例可签发一次测试凭证检查状态，再撤销并确认返回 403。已有授权时不要为测试覆盖它。真实问答仍需有效模型密钥与 iPhone 验证。
