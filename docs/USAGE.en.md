# Shadowrocket setup · v2.4.1

Chat and vision answers start with the model reported by the API for that response, such as `ChatGPT · GPT-6.3 Astra`. Missing, malformed or conflicting model IDs leave the answer unlabelled. The system footer stays unchanged. Paired v2.3.0 clients receive the heading as soon as the gateway is upgraded.

An iPhone using the public HTTPS endpoint needs only Shadowrocket. Administration uses a private network on the server and Mac. The bundled domain is for the instance owner only. For a separate deployment, replace the domain in the client, management code, tests and proxy templates, then rebuild and pin both scripts and the module. See [deployment notes](DEVELOPMENT.md#部署双入口网关).

1. On an authorized Mac, open the private admin page. Save a dedicated OpenAI key and a Chat Completions model such as `gpt-5-mini`. The initial check retrieves model metadata. It requires read permission and does not test a completion. Confirm [service availability](https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories).
2. Generate a QR code on the private admin page. Use the iPhone camera or open the complete import URL in Safari. It contains a single-use pairing ticket in the fragment, valid for five minutes. Keep it private. A new ticket cancels the previous one.
3. The [wizard](https://siri.cw-info.top/setup) checks the local settings page on arrival and on returning to Safari. You can open it before generating the QR code. Follow its illustrated steps to enable the module, install and trust only your own local certificate, then reconnect. Keep the gateway outside the decryption list.
4. Once a compatible panel responds, the wizard skips these steps. An invitation opens local confirmation automatically. Confirming replaces the previous device credential and enables only chat. Device access lasts until revoked or replaced. Revoke it immediately if the phone or credential is lost. Generate a new invitation if the link expires or the page is refreshed. The public setup page alone cannot authorize a device.

Shadowrocket stores the device credential locally. Avoid untrusted scripts. Revoke access from the Mac if lost. Chat is enabled by default. The managed instance has no drawing profile and disables history. Traffic may follow the original system path when the script does not run.

For a private-only deployment, omit `SIRI_ADMIN_ORIGIN`, set `SIRI_ACCESS_USER`, `OPENAI_API_KEY` and `SIRI_MODEL` on the server and run `npm start` with Node.js 22.12+. Use an authenticated identity proxy reachable by the phone and leave the device credential blank. See [full setup and limitations](USAGE.md).

Disable older pinned versions and import https://siri.cw-info.top/Siri.LLM.live.sgmodule once. Use Update Modules in Shadowrocket for later releases. Use the module check on the setup page before pairing. Only the separate settings host and the intercepted Siri endpoint belong in the decryption list. Keep the gateway out.
