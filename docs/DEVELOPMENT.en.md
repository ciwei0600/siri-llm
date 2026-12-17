# Building the Shadowrocket client

Use Node.js 22.12 or later. Run `npm ci --ignore-scripts`, `npm run build`, `npm test` and `npm audit`. The gateway uses Node built-ins. After committing the bundles, run `node release.mjs "$(git rev-parse HEAD)"` and check `shasum -a 256 -c SHA256SUMS`. Commit the generated module and publish its full commit URL. See the [release procedure](DEVELOPMENT.md).
