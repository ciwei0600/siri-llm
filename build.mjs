import { build } from "esbuild";
import { readFileSync } from "node:fs";

const {version} = JSON.parse(readFileSync("package.json","utf8"));
await build({
	entryPoints: {"SiriLLM.request":"src/request.entry.mjs","SiriLLM.web":"src/web.entry.mjs"},
	outdir:"dist", format:"iife", platform:"browser", target:"es2022",
	bundle:true, minify:true, legalComments:"none", charset:"ascii",
	tsconfigRaw:{compilerOptions:{alwaysStrict:true}},
	define:{__VERSION__:JSON.stringify(version)},
});

// Offline QR renderer for the private gateway. No registry or CDN at runtime.
await build({
	entryPoints:["node_modules/qrcode-generator/dist/qrcode.mjs"],
	outfile:"gateway/qr.generated.mjs", format:"esm", platform:"node", target:"node22",
	bundle:true, minify:true, banner:{js:"// qrcode-generator 2.0.4, Copyright (c) 2009 Kazuhiko Arase. MIT, see licenses/qrcode-generator.txt"},
});
