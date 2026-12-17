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
