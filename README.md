<p align="center">
  <img src="icons/siri-llm.png" width="180" alt="Siri 大模型图标">
</p>

<h1 align="center">Siri 大模型</h1>

<p align="center">
  <a href="https://t.me/SurgeCommunity"><img src="https://img.shields.io/badge/Surge-%E6%94%AF%E6%8C%81-orange?style=flat-square" alt="Surge"></a>
  <a href="https://t.me/Loon0x00"><img src="https://img.shields.io/badge/Loon-%E6%94%AF%E6%8C%81-blue?style=flat-square" alt="Loon"></a>
  <a href="https://t.me/egern_app"><img src="https://img.shields.io/badge/Egern-%E6%94%AF%E6%8C%81-0d9488?style=flat-square" alt="Egern"></a>
  <a href="https://t.me/QuanXApp"><img src="https://img.shields.io/badge/Quantumult%20X-%E6%94%AF%E6%8C%81-brightgreen?style=flat-square" alt="Quantumult X"></a>
  <a href="https://t.me/StashFans"><img src="https://img.shields.io/badge/Stash-%E6%94%AF%E6%8C%81-purple?style=flat-square" alt="Stash"></a>
  <a href="https://t.me/ShadowrocketApp"><img src="https://img.shields.io/badge/Shadowrocket-%E6%94%AF%E6%8C%81-red?style=flat-square" alt="Shadowrocket"></a>
</p>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

## 来源与本仓库改动

本仓库独立维护，保留 [SirilLM/siri-llm](https://github.com/SirilLM/siri-llm) 的 Git 历史。原作者为 **baby（Yu9191）**，基于 [v1.7.0 · d428f19](https://github.com/SirilLM/siri-llm/tree/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18)。沿用 [MIT 许可证](LICENSE)，保留 [NOTICE](NOTICE) 和[第三方许可](licenses/NSNanoCat-util.txt)。

本次仅补充中英文来源与变更说明、[安全审查报告](反思/2026-12-17/gpt/安全审查.md)、[SHA-256 校验清单](反思/2026-12-17/gpt/SHA256SUMS)及维护说明。源码、生成脚本、五份代理配置、依赖和测试均与上游一致。尚未修复风险或发布新版本。

> [!WARNING]
> 下方安装链接及模块内的脚本地址均指向上游可变的 `main` 分支。本次审查仅覆盖上述提交。模块会在本地保存密钥和会话，建议避免在手机端填写生产密钥。

## 上游使用说明

Surge、Loon、Quantumult X、Stash、Shadowrocket 通用：把 Siri 的通用问答和画图改成用你自己的大模型，不需要服务器。

写作工具的「撰写」和视觉智能也一并接管，每一项都能单独开关，关掉的原样交给千问。
支持 Grok、Claude、GPT、Gemini、DeepSeek，以及 OpenAI 兼容和 Claude 格式的中转，还能添加自己的服务商。
Responses、Claude 格式和 DeepSeek 可以打开联网搜索，回答附来源卡片。

## 打开方法

装好并开启 MITM 后，打开 iOS 设置 → 千问 → 反馈与申诉，浏览器会直接打开设置面板。
模型、密钥、提示词和每一项开关都在里面改，Surge、Loon、Stash 也可以在模块 / 插件 / 覆写参数里填。

## 安装（跟随上游 main）

先开启 MITM 并信任证书，再按你用的工具安装。

### Surge/Egern 模块

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.sgmodule

### Loon 插件

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.lpx

### Quantumult X 远程重写

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.quanx.conf

### Stash 覆写

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.stoverride

覆写参数需要 Stash 5.0 及以上。

### Shadowrocket 模块

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.shadowrocket.sgmodule

脚本用 WebView 引擎，需要 Shadowrocket 2.2.78 及以上。

Surge 和 Stash 的脚本默认一天更新一次，想马上用新版，在工具里手动更新。

参数、画图、自定义服务商等见[使用说明](docs/USAGE.md)，自己构建见[开发说明](docs/DEVELOPMENT.md)。

> 真机验证过：Surge 和 Loon 的文字回答，视觉智能；续聊和 Gemini 画图的写法由 [@Rabbit-Spec](https://github.com/Rabbit-Spec) 在 iOS 和 Mac 上测试过；Quantumult X 的远程重写导入由 [@macdaox](https://github.com/macdaox) 在真机上测试过。
> 其余画图、联网搜索、写作工具、账号名，Quantumult X 导入之后的运行，以及 Stash 没在真机上用过，依据抓包、官方文档和自动测试编写；设置面板换了新界面，还没有在真机上看过。
> Shadowrocket 没有官方的模块文档，写法依据官方更新日志和 [@lijedi](https://github.com/lijedi) 在真机上跑通的配置，整套脚本没在小火箭上用过。

## 免责声明

本项目仅供学习交流使用，请在合法合规的前提下使用。
与千问及其关联公司无关，使用产生的任何后果由使用者自行承担。

## License

[MIT license](LICENSE)

脚本里打包了 [@nsnanocat/util](https://github.com/NSNanoCat/util)（Apache-2.0），见 [NOTICE](NOTICE)。

## 致谢

- [@Rabbit-Spec](https://github.com/Rabbit-Spec)：提交了续聊、Gemini 原生画图和断流重试的修复，重做了设置面板的界面，并在 iOS 和 Mac 上测试。
- [@macdaox](https://github.com/macdaox)：提交了 Quantumult X 远程重写导入报错的修复（去掉配置文件的段头），并在真机上测试。
- [@leozvc](https://github.com/leozvc)：提交了 Shadowrocket 的支持（专用模块、存储删除和平台识别）。
- [@lijedi](https://github.com/lijedi)：提供了小火箭真机跑通文字问答的配置（WebView 引擎、读请求体），脚本引擎的写法参照了它。
- [@shine1973](https://github.com/shine1973)：提交了 DeepSeek 联网搜索和来源引用卡片的实现。
- [@flipped0119](https://github.com/flipped0119)：提交了中转的 Responses 格式、Responses 与 Claude 格式的联网搜索，以及 gpt-image 画图默认 JPEG，并在自己的中转上测试。
- [@imbbbbb](https://github.com/imbbbbb)：提供了情感支持和精神鼓励。
