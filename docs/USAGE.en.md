# Shadowrocket setup · v2.1.0

An iPhone using the public HTTPS endpoint needs only Shadowrocket. Administration uses a private network on the server and Mac. The bundled domain is for the instance owner only. For a separate deployment, replace the domain in the client, management code, tests and proxy templates, then rebuild and pin both scripts and the module. See [deployment notes](DEVELOPMENT.md#部署双入口网关).

1. On an authorized Mac, open the private admin page. Save a dedicated OpenAI key and a Chat Completions model such as `gpt-5-mini`. The initial check retrieves model metadata. It requires read permission and does not test a completion. Confirm [service availability](https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories).
2. Issue a device credential and copy it within two minutes. Transfer it privately to your phone. It expires in seven days. Reissuing or revoking it invalidates the previous credential. The server stores its digest and expiry.
3. Enable the system extension, disable previous modules and rotate old keys. Import the pinned module from the README. Enable HTTPS decryption with your own certificate. Keep the gateway outside the decryption list.
4. Open `https://siri-llm.invalid/` in Safari while connected. Confirm the HTTPS gateway origin and `default` profile. Paste only the `sr_` device credential. Verify and save, then test with a harmless prompt. A browser opening the public gateway root receives 403 by design.

Shadowrocket stores the device credential locally. Avoid untrusted scripts. Revoke access from the Mac if lost. Chat is enabled by default. The managed instance has no drawing profile and disables history. Traffic may follow the original system path when the script does not run.

For a private-only deployment, omit `SIRI_ADMIN_ORIGIN`, set `SIRI_ACCESS_USER`, `OPENAI_API_KEY` and `SIRI_MODEL` on the server and run `npm start` with Node.js 22.12+. Use an authenticated identity proxy reachable by the phone and leave the device credential blank. See [full setup and limitations](USAGE.md).
