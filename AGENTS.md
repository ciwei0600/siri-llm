# Siri-LLM 审查副本

本仓库保留 [SirilLM/siri-llm](https://github.com/SirilLM/siri-llm) 的 Git 历史、MIT 许可证、NOTICE 和第三方许可。基线与已做改动见 [README](README.md)。

## 架构与运行

- 五种代理配置匹配请求，加载 dist 中的 JavaScript。源码入口在 src/*.entry.mjs，构建由 build.mjs 和 bundle-options.mjs 完成。代理工具提供网络和存储能力。
- 使用 Node.js 22 和 npm。用 `npm ci --ignore-scripts` 安装锁定依赖，`npm test` 运行测试。构建会覆盖生成文件，建议在临时副本按 [开发说明](docs/DEVELOPMENT.md) 执行。
- 本副本没有部署服务器或自有域名。现有配置仍读取上游 main，使用前先看 [审查报告](反思/2026-12-17/gpt/安全审查.md)。

## 维护

保留上游署名和许可证。每次同步记录完整提交、脚本来源、功能差异、验证结果及真机覆盖情况。禁止提交真实密钥、证书私钥、原始抓包或私人对话。纯文档改动保留上游版本号。
