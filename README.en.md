<p align="center">
  <img src="icons/siri-llm.png" width="180" alt="Siri LLM icon">
</p>

<h1 align="center">Siri LLM</h1>

<p align="center">
  <a href="https://t.me/SurgeCommunity"><img src="https://img.shields.io/badge/Surge-Supported-orange?style=flat-square" alt="Surge"></a>
  <a href="https://t.me/Loon0x00"><img src="https://img.shields.io/badge/Loon-Supported-blue?style=flat-square" alt="Loon"></a>
  <a href="https://t.me/egern_app"><img src="https://img.shields.io/badge/Egern-Supported-0d9488?style=flat-square" alt="Egern"></a>
  <a href="https://t.me/QuanXApp"><img src="https://img.shields.io/badge/Quantumult%20X-Supported-brightgreen?style=flat-square" alt="Quantumult X"></a>
  <a href="https://t.me/StashFans"><img src="https://img.shields.io/badge/Stash-Supported-purple?style=flat-square" alt="Stash"></a>
  <a href="https://t.me/ShadowrocketApp"><img src="https://img.shields.io/badge/Shadowrocket-Supported-red?style=flat-square" alt="Shadowrocket"></a>
</p>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

## Source and changes in this copy

This independent copy preserves the Git history of [SirilLM/siri-llm](https://github.com/SirilLM/siri-llm) at [v1.7.0 · d428f19](https://github.com/SirilLM/siri-llm/tree/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18). Original author **baby (Yu9191)**. See the [MIT license](LICENSE), [NOTICE](NOTICE) and [third-party license](licenses/NSNanoCat-util.txt).

We added a [security review in Chinese](反思/2026-12-17/gpt/安全审查.md), [SHA-256 checksums](反思/2026-12-17/gpt/SHA256SUMS), maintenance notes and provenance in both READMEs. The source, bundles, five proxy configurations, dependencies and tests are unchanged. No fixes or new release are included.

> [!WARNING]
> The installation links below and the scripts they load follow the upstream `main` branch. The review covers only the commit above. Keep production keys off the device. The module stores credentials and conversation history locally.

## Upstream documentation

Works with Surge, Loon, Quantumult X, Stash, and Shadowrocket: replace Siri's general Q&A and image generation with your own LLM—no server needed.

The "Compose" feature in Writing Tools and Visual Intelligence are also covered. Each feature can be toggled separately; when disabled, it falls back to Qwen as before.
Supports Grok, Claude, GPT, Gemini, DeepSeek, plus OpenAI-compatible and Claude-format relays, and you can add custom providers.
Responses, Claude formats, and DeepSeek can enable web search, with source cards attached to answers.

## Opening the Settings Panel

After installing and enabling MITM, go to iOS Settings → Qwen → Feedback & Complaints, and the browser will open the settings panel directly.
Models, keys, prompts, and individual toggles can all be changed there. Surge, Loon, and Stash can also set them through module / plugin / override arguments.

## Installation from upstream (tracks main)

Enable MITM and trust the certificate first, then install for your tool.

### Surge/Egern Module

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.sgmodule

### Loon Plugin

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.lpx

### Quantumult X Remote Rewrite

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.quanx.conf

### Stash Override

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.stoverride

Override arguments require Stash 5.0 or later.

### Shadowrocket Module

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.shadowrocket.sgmodule

Scripts use the WebView engine, requiring Shadowrocket 2.2.78 or later.

Surge and Stash scripts update once a day by default. To use a new version immediately, update manually in the app.

See [Usage](docs/USAGE.en.md) for parameters, image generation, custom providers, etc.; see [Development](docs/DEVELOPMENT.en.md) to build it yourself.

> Verified on real devices: text answers and Visual Intelligence on Surge and Loon; follow-up chat and Gemini image generation syntax were tested by [@Rabbit-Spec](https://github.com/Rabbit-Spec) on iOS and Mac; Quantumult X remote rewrite import was tested by [@macdaox](https://github.com/macdaox) on a real device.
> The rest—image generation, web search, Writing Tools, account names, runtime after Quantumult X import, and Stash—was not tested on a real device; it was written based on packet captures, official docs, and automated tests. The settings panel has a new UI and has not yet been checked on a real device.
> Shadowrocket has no official module documentation; the implementation is based on official changelogs and the configuration [@lijedi](https://github.com/lijedi) got working on a real device. The full script set has not been used on Shadowrocket.

## Disclaimer

This project is for learning and exchange only; use it in compliance with applicable laws and regulations.
It is not affiliated with Qwen or its affiliates; any consequences of use are borne by the user.

## License

[MIT license](LICENSE)

Bundles [@nsnanocat/util](https://github.com/NSNanoCat/util) (Apache-2.0); see [NOTICE](NOTICE).

## Acknowledgments

- [@Rabbit-Spec](https://github.com/Rabbit-Spec): contributed fixes for follow-up chat, native Gemini image generation, and retry on interrupted connections, redesigned the settings panel UI, and tested on iOS and Mac.
- [@macdaox](https://github.com/macdaox): fixed the Quantumult X remote rewrite import error (removed the section header from the config file) and tested on a real device.
- [@leozvc](https://github.com/leozvc): contributed Shadowrocket support (dedicated module, storage deletion, and platform detection).
- [@lijedi](https://github.com/lijedi): provided a real-device Shadowrocket configuration for text Q&A (WebView engine, reading request body); the script-engine implementation follows it.
- [@shine1973](https://github.com/shine1973): implemented DeepSeek web search and source citation cards.
- [@imbbbbb](https://github.com/imbbbbb): provided emotional support and encouragement.
- [@flipped0119](https://github.com/flipped0119): contributed the Responses format for relays, web search for the Responses and Claude formats, and default JPEG for gpt-image, and tested on their own relay.
