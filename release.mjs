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
const date = new Date().toISOString().slice(0,19).replace("T"," ") + " UTC";
const root = "https://raw.githubusercontent.com/ciwei0600/siri-llm/" + sha + "/";
const moduleName = "Siri.LLM.shadowrocket.sgmodule";
const rule = (name,pattern,size,timeout) => "SiriLLM."+name+" = type=http-request,pattern="+pattern+
	",script-path="+root+"dist/SiriLLM."+name+".js,requires-body=true,max-size="+size+",timeout="+timeout+",engine=webview";
writeFileSync(moduleName, [
	"#!name=Siri 大模型 · Shadowrocket",
	"#!desc=仅连接私有 HTTPS 网关，设置 https://"+PANEL_HOST+"/ 。原作 baby (Yu9191)，安全改版 ciwei0600。",
	"#!author=baby (Yu9191), ciwei0600",
	"#!homepage=https://github.com/ciwei0600/siri-llm",
	"#!system=ios","#!category=AI","#!version="+version,"#!date="+date,"",
	"[Host]", PANEL_HOST+" = 192.0.2.1", "",
	"[Script]",
	rule("request",SIRI_ROUTE.source,4194304,115),
	rule("web","^https:\\/\\/"+PANEL_HOST.replaceAll(".","\\.")+"\\/.*$",8192,20),"",
	"[MITM]","hostname = %APPEND% "+SIRI_HOST+", "+PANEL_HOST,"",
].join("\n"));
writeFileSync("SHA256SUMS",[...files,moduleName].map(file=>createHash("sha256").update(readFileSync(file)).digest("hex")+"  "+file+"\n").join(""));
