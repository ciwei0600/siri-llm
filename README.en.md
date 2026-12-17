# Siri LLM for Shadowrocket

[简体中文](README.md) · [Setup](docs/USAGE.en.md) · [Build](docs/DEVELOPMENT.en.md) · [Checksums](SHA256SUMS)

**Version 2.1.0 requires an authenticated, self-hosted HTTPS gateway.** This edition supports Shadowrocket only. Provider keys stay on the server. It supports Siri chat, writing, vision, optional text follow-ups and inline image generation.

With the new public HTTPS endpoint, an iPhone needs only Shadowrocket and a revocable seven-day device credential. The admin page stays on a private network. The bundled domain is for a single owner. Follow the [setup guide](docs/USAGE.en.md) to deploy your own gateway. Disable old modules, rotate previously used keys, and import the [pinned Shadowrocket module](https://raw.githubusercontent.com/ciwei0600/siri-llm/3b7d9932a402cf5b51f11da806dc6b7f4e495f9d/Siri.LLM.shadowrocket.sgmodule). Open `https://siri-llm.invalid/` in Safari to configure the gateway and clear indexed legacy data. The module and both [bundles](https://github.com/ciwei0600/siri-llm/tree/f053a06259abcedb92569038cdd389d252add3e2/dist) use full commit IDs.

## Attribution and changes

Maintained independently by ciwei0600, based on [SirilLM/siri-llm v1.7.0](https://github.com/SirilLM/siri-llm/tree/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18) by **baby (Yu9191)**. The repository retains upstream history, the [MIT license](LICENSE), [credits](https://github.com/SirilLM/siri-llm/blob/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18/README.en.md) and [NOTICE](NOTICE).

This edition removes other clients, the original account interception, balance display, on-device provider credentials and persistent conversation storage. A local panel controls features and selects a gateway profile. The gateway enforces authenticated access, preconfigured HTTPS destinations, no upstream redirects and bounded memory retention. Scripts stop locally on handled errors. External image downloads are disabled.

Verified using simulated client APIs, local gateway tests and a mobile-width browser. 162 tests passed, four device fixtures were unavailable. Physical iPhone behavior and live model calls remain unverified. Traffic may follow the original path when the proxy skips the script.
