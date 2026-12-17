# Siri LLM for Shadowrocket

[简体中文](README.md) · [Setup](docs/USAGE.en.md) · [Build](docs/DEVELOPMENT.en.md) · [Checksums](SHA256SUMS)

**Version 2.3.1 requires an authenticated, self-hosted HTTPS gateway.** This edition supports Shadowrocket only. Provider keys stay on the server. It supports Siri chat, writing, vision, optional text follow-ups and inline image generation.

Chat and vision answers start with the model reported by the API for that response, such as `ChatGPT · GPT-6.3 Astra`. Missing, malformed or conflicting model IDs leave the answer unlabelled. The system footer stays unchanged. Paired v2.3.0 clients receive the heading as soon as the gateway is upgraded.

With the new public HTTPS endpoint, an iPhone needs only Shadowrocket and a revocable seven-day device credential. The admin page stays on a private network. The bundled domain is for a single owner. Follow the [setup guide](docs/USAGE.en.md) to deploy your own gateway. Generate a five-minute, single-use QR code on the Mac admin page. Scan it or open the complete import URL in Safari. Install the module, return to Safari, then open local settings and confirm. For manual setup, disable old modules, rotate previously used keys, and import the [pinned Shadowrocket module](https://raw.githubusercontent.com/ciwei0600/siri-llm/3ee30bc72a6ffd51d4e18d2baa6e886a40fd4c7c/Siri.LLM.shadowrocket.sgmodule). Open `https://siri-panel.cw-info.top/` in Safari to configure the gateway and clear indexed legacy data. The module and both [bundles](https://github.com/ciwei0600/siri-llm/tree/894ece65fb64b433a216e07e9d27ff7e6c593114/dist) use full commit IDs.

For remote updates, disable the pinned module and import the [update channel](https://siri.cw-info.top/Siri.LLM.live.sgmodule) once. Use Update Modules in Shadowrocket or enable background module updates. The channel trusts future releases on this host. Each script URL includes its SHA-256 digest. Device authorization expires independently.

## Attribution and changes

Maintained independently by ciwei0600, based on [SirilLM/siri-llm v1.7.0](https://github.com/SirilLM/siri-llm/tree/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18) by **baby (Yu9191)**. The repository retains upstream history, the [MIT license](LICENSE), [credits](https://github.com/SirilLM/siri-llm/blob/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18/README.en.md) and [NOTICE](NOTICE).

This edition removes other clients, the original account interception, balance display, on-device provider credentials and persistent conversation storage. A local panel controls features and selects a gateway profile. The gateway enforces authenticated access, preconfigured HTTPS destinations, no upstream redirects and bounded memory retention. Scripts stop locally on handled errors. External image downloads are disabled.

Verified using simulated client APIs, local gateway tests and a mobile-width browser. 169 tests passed, four device fixtures were unavailable. These tests do not exercise a physical iPhone or a live provider. Traffic may follow the original path when the proxy skips the script.
