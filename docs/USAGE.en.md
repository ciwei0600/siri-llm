# Shadowrocket setup

Use a trusted private HTTPS gateway. Configure `SIRI_ACCESS_USER`, `OPENAI_API_KEY` and `SIRI_MODEL` on a trusted server and run `npm start` with Node.js 22.12+. The listener is loopback-only. Use an authenticated proxy such as [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) that replaces incoming identity headers with the verified login in `Tailscale-User-Login`. Keep the service private. Check connectivity while Shadowrocket is active.

Disable previous modules. Import the pinned module from the README, enable HTTPS decryption using your own certificate, then open `https://siri-llm.invalid/` locally. Enter the private HTTPS origin and profile name, check connectivity and save. Keep provider keys off the phone. The local panel can clear known v1 data after confirmation. Revoke old keys separately.

Chat is enabled by default. History requires both the client switch and `SIRI_HISTORY_SECONDS` between 1 and 600. Generated images expire after 60 seconds. If the client bypasses the script, the original system path can still run. See [full setup and limitations](USAGE.md).
