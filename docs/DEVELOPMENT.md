# 小火箭版构建与验证

Node.js 22.12+。网关无第三方运行时依赖。esbuild 仅负责构建两个独立脚本。

```sh
npm ci --ignore-scripts --registry=https://registry.npmjs.org
npm audit --registry=https://registry.npmjs.org
npm run build
npm test
git diff --check
```

上游协议、字节处理、模型格式和真实样本测试继续保留。废弃的客户端、旧网页设置、代理库、手机存储和异常放行测试随对应实现移除。新增集成测试直接运行 dist，使用内存模拟小火箭 API、本地 Node 网关和合成模型响应，覆盖密钥隔离、身份检查、消息最小化、缓存、绘图和错误处理。四项样本对照测试读取自备脱敏样本，缺失时跳过。不要提交样本。

## 固定版本发布

1. 先在任务分支提交已验证的源码和两份 dist 成品。运行 `node release.mjs "$(git rev-parse HEAD)"`。生成器要求完整提交并对照 Git 对象验证脚本与版本。
2. 运行 `shasum -a 256 -c SHA256SUMS`。检查 `Siri.LLM.shadowrocket.sgmodule` 中两个脚本均指向本仓库的固定提交，校对版本和 UTC 时间。将模块和清单提交。
3. 把第二个提交的完整 SHA 写入中英文 README 下载链接。合入 main 后推送并核对公开下载文件。以后更新应使用新的模块链接。
4. 真机验收需验证小火箭 WebView 安全随机数、本地域名响应、网关身份与连通性、Siri 呈现、主动关闭和失联情形。手机脚本无法控制客户端未执行脚本的路径。

历史报告和哈希仅对应 [v1.7.0](https://github.com/SirilLM/siri-llm/tree/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18)。核对当前版本请使用仓库根目录清单。
