# Siri LLM for Shadowrocket

[简体中文](README.md) · [Setup](docs/USAGE.en.md) · [Build](docs/DEVELOPMENT.en.md) · [Checksums](SHA256SUMS)

**Version 2.2.0 requires an authenticated, self-hosted HTTPS gateway.** This edition supports Shadowrocket only. Provider keys stay on the server. It supports Siri chat, writing, vision, optional text follow-ups and inline image generation.

With the new public HTTPS endpoint, an iPhone needs only Shadowrocket and a revocable seven-day device credential. The admin page stays on a private network. The bundled domain is for a single owner. Follow the [setup guide](docs/USAGE.en.md) to deploy your own gateway. Generate a five-minute, single-use QR code on the Mac admin page. Scan it or open the complete import URL in Safari. Install the module, return to Safari, then open local settings and confirm. For manual setup, disable old modules, rotate previously used keys, and import the [pinned Shadowrocket module](https://raw.githubusercontent.com/ciwei0600/siri-llm/0c06c31108dc195c6dc89f07ea789624c67b05cd/Siri.LLM.shadowrocket.sgmodule). Open `https://siri-llm.invalid/` in Safari to configure the gateway and clear indexed legacy data. The module and both [bundles](https://github.com/ciwei0600/siri-llm/tree/9bf4909dc73b849861ed7ce18de52013528d1a0e/dist) use full commit IDs.

## Attribution and changes

Maintained independently by ciwei0600, based on [SirilLM/siri-llm v1.7.0](https://github.com/SirilLM/siri-llm/tree/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18) by **baby (Yu9191)**. The repository retains upstream history, the [MIT license](LICENSE), [credits](https://github.com/SirilLM/siri-llm/blob/d428f19f56bf3b55dd7b9934a83a5f61dbcf7c18/README.en.md) and [NOTICE](NOTICE).

This edition removes other clients, the original account interception, balance display, on-device provider credentials and persistent conversation storage. A local panel controls features and selects a gateway profile. The gateway enforces authenticated access, preconfigured HTTPS destinations, no upstream redirects and bounded memory retention. Scripts stop locally on handled errors. External image downloads are disabled.

Verified using simulated client APIs, local gateway tests and a mobile-width browser. 163 tests passed, four device fixtures were unavailable. Physical iPhone behavior and live model calls remain unverified. Traffic may follow the original path when the proxy skips the script.
