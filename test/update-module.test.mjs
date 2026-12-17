import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PANEL } from "../src/mobile.mjs";
const read = path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const live=read("deploy/Siri.LLM.live.sgmodule");
const pinned=read("Siri.LLM.shadowrocket.sgmodule");
const scripts=mod=>mod.split("\n").filter(row=>row.startsWith("SiriLLM.")).map(row=>({
	url:row.match(/script-path=([^,]+)/)[1],pattern:new RegExp(row.match(/pattern=([^,]+)/)[1]),body:row.includes("requires-body=true"),
}));
test("stable install points to published manifest and immutable scripts, separate from device authorization",()=>{
	const guide=read("gateway/setup.html");
	const base="https://siri.cw-info.top/";
	assert(guide.includes('href="shadowrocket://install?module='+base+'Siri.LLM.live.sgmodule"'));
	assert(live.includes("#!version="+JSON.parse(read("package.json")).version+"\n"));
	assert.doesNotMatch(live,/raw\.githubusercontent|sr_[a-f0-9]{64}|p_[a-f0-9]{48}|sk-|#pair=/);
	const paths=["request","web"].map(name=>{
		const digest=createHash("sha256").update(read("dist/SiriLLM."+name+".js")).digest("hex");
		return base+"scripts/SiriLLM."+name+"."+digest+".js";
	});
	assert.deepEqual([...new Set(scripts(live).map(s=>s.url))].sort(),paths.sort());
	for(const {url} of scripts(pinned))assert.match(url,/^https:\/\/raw\.githubusercontent\.com\/ciwei0600\/siri-llm\/[a-f0-9]{40}\/dist\/SiriLLM\.(web|request)\.js$/);
});
test("both module variants handle only the right paths and do not require bodies for GET probes",()=>{
	for(const mod of [live,pinned]){
		assert.equal(mod.split("hostname = %APPEND% ")[1].trim(),"prod-yabuli.qianwen.com, siri-panel.cw-info.top");
		const rules=scripts(mod);
		const matches=url=>rules.filter(rule=>rule.pattern.test(url)).map(rule=>rule.body);
		for(const path of ["","ready"])assert.deepEqual(matches(PANEL+"/"+path),[false]);
		for(const path of ["state","pair","save","test","clear","forget","legacy"])assert.deepEqual(matches(PANEL+"/"+path),[true]);
		assert.deepEqual(matches("https://prod-yabuli.qianwen.com/v1/sessions/responses"),[true]);
		for(const url of [PANEL+"/other","https://siri.cw-info.top/siri/pair","https://siri.cw-info.top/setup"])assert.deepEqual(matches(url),[]);
	}
});
