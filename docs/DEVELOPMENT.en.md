# Building the Shadowrocket client

Use Node.js 22.12 or later. Run `npm ci --ignore-scripts`, `npm run build`, `npm test` and `npm audit`. The build bundles the offline QR encoder for the gateway. No runtime npm install is required. After committing the bundles, run `node release.mjs "$(git rev-parse HEAD)"` and check `shasum -a 256 -c SHA256SUMS`. Commit the generated module and publish its full commit URL in gateway/setup.html and both READMEs. See the [release procedure](DEVELOPMENT.md).
