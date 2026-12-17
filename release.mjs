import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { PANEL_HOST, SIRI_HOST, SIRI_ROUTE } from "./src/constants.mjs";

const {version} = JSON.parse(readFileSync("package.json","utf8"));
const sha = process.argv[2];
if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Provide the full script commit ID");
const files = ["dist/SiriLLM.request.js","dist/SiriLLM.web.js"];
for (const file of [...files, "package.json", "src/constants.mjs"]) {
	if (!readFileSync(file).equals(execFileSync("git",["show",sha+":"+file]))) throw new Error("Commit mismatch: "+ file);
}
const digest = file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const date = new Date().toISOString().slice(0,19).replace("T"," ") + " UTC";
const root = "https://raw.githubusercontent.com/ciwei0600/siri-llm/" + sha + "/";
const panel = "^https:\\/\\/"+PANEL_HOST.replaceAll(".","\\.")+"\\/";
function render(live){
	const rule = (name,script,pattern,size,timeout) => {
		const file="dist/SiriLLM."+script+".js";
		const path=live?"https://siri.cw-info.top/scripts/SiriLLM."+script+"."+digest(file)+".js":root+file;
		const body=size?",requires-body=true,max-size="+size:"";
		return "SiriLLM."+name+" = type=http-request,pattern="+pattern+",script-path="+path+body+",timeout="+timeout+",engine=webview";
	};
	return [
		"#!name=Siri 大模型 · "+(live?"更新版":"Shadowrocket"),
		"#!desc="+(live?"在小火箭中点更新模块。":"固定版。")+"设置 https://"+PANEL_HOST+"/ 。原作 baby (Yu9191)，安全改版 ciwei0600。",
		"#!author=baby (Yu9191), ciwei0600",
		"#!homepage=https://github.com/ciwei0600/siri-llm",
		"#!system=ios","#!category=AI","#!version="+version,"#!date="+date,"",
		"[Script]",
		rule("request","request",SIRI_ROUTE.source,4194304,115),
		// Navigation and the readiness check are GETs with no request body.
		rule("panel","web",panel+"(?:ready)?$",0,20),
		rule("web","web",panel+"(?:state|pair|save|test|clear|forget|legacy)$",8192,20),"",
		"[MITM]","hostname = %APPEND% "+SIRI_HOST+", "+PANEL_HOST,"",
	].join("\n");
}
const pinned = "Siri.LLM.shadowrocket.sgmodule";
const live = "deploy/Siri.LLM.live.sgmodule";
writeFileSync(pinned,render(false));
writeFileSync(live,render(true));
writeFileSync("SHA256SUMS",[...files,pinned,live].map(file=>digest(file)+"  "+file+"\n").join(""));
