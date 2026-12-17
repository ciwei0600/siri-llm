import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import vm from "node:vm";
import { setTimeout as sleep } from "node:timers/promises";
import { createGateway } from "../gateway/service.mjs";
import { config, PANEL } from "../src/mobile.mjs";
import { SIRI_HOST } from "../src/constants.mjs";
import { siriBody, visionBody, composeBody, fakePng, parseFrames, joinDeltas, AGENTS } from "./helpers.mjs";

const credential = "fixture-credential-not-a-real-key";
const openai = { Provider:"openai", OpenAIKey:credential, OpenAIModel:"fixture-model", ImageProvider:"openai" };
const user = "reader@example.test";
const example = { origin:"https://assistant.example.test", name:"default",chat:true };
const url = "https://"+SIRI_HOST+"/v1/sessions/responses";
const ask = siriBody("问千问，样本测试");
const png = Buffer.from(fakePng(30,20)).toString("base64");
const picture = [{type:"image_url",image_url:{url:"data:image/png;base64,"+png}}];
const choices = content => Response.json({choices:[{message:{content}}]});
const code = name => readFileSync(new URL("../dist/SiriLLM."+name+".js",import.meta.url),"utf8");

async function setup(t, options={}) {
	const calls = [], store = new Map(), modelCalls = [];
	const api = {reply:()=>choices("网关回答")};
	const server = createGateway({
		user, profiles:{default:openai,other:openai},
		transport:(target,init)=>{modelCalls.push({target,init});return api.reply(target,init);}, ...options,
	});
	server.listen(0,"127.0.0.1");
	await once(server,"listening");
	t.after(()=>{server.closeAllConnections();server.close();});
	const local = "http://127.0.0.1:"+server.address().port;
	const run = (file,request) => new Promise((resolve,reject)=>{
		const context = {
			crypto, $rocket:"test", $request:request, $done:output=>output.response ? resolve(output.response) : reject(new Error("unexpected pass-through")),
			$persistentStore:{read:k=>store.get(k)??null,write:(v,k)=>{store.set(k,v);return true;}},
			$httpClient:{post:(opts,callback)=>{
				calls.push(opts);
				if (options.pair && opts.url==="https://siri.cw-info.top/siri/pair") return callback(null,{status:200},JSON.stringify(options.pair));
				if (![example.origin,"https://siri.cw-info.top"].some(origin=>opts.url.startsWith(origin+"/siri/"))) return reject(new Error("unapproved origin"));
				fetch(local+new URL(opts.url).pathname,{method:"POST",headers:{...opts.headers,"Tailscale-User-Login":user},body:opts.body})
					.then(async r=>callback(null,{status:r.status},await r.text())).catch(reject);
			}},
		};
		vm.runInNewContext(code(file),context,{timeout:1200});
	});
	const screen = await run("web",{method:"GET",url:PANEL+"/"});
	const token = JSON.parse(store.get("SiriLLM.v2.panel")).token;
	const panel = (op,data={},headers={})=>run("web",{url:PANEL+"/"+op,method:"POST",headers:{origin:PANEL,"x-panel":token,...headers},body:JSON.stringify(data)});
	const request = (body=ask,agent="chat",uri=url)=>run("request",{url:uri,body:JSON.stringify(body),method:"POST",headers:{"User-Agent":AGENTS[agent],Authorization:"Bearer fixture-qwen",Cookie:"private-cookie"}});
	const save = async patch=>assert.equal((await panel("save",{...example,...patch})).status,200);
	return Object.assign(api,{run,save,panel,request,screen,calls,store,modelCalls,local});
}

test("only explicit HTTPS origins and known fields, no device secrets",()=>{
	for(const origin of ["http://a.test","https://a.test?q=1","https://key@a.test","https://a.test/host","https://127.0.0.1","https://a.test#x","https://a.test:80000","https://oauth2-open.qianwen.com"]) assert.throws(()=>config({...example,origin}));
	assert.throws(()=>config({...example,OpenAIKey:"fixture"}));
	assert.throws(()=>createGateway({profiles:{default:openai},user:""}));
	assert.throws(()=>createGateway({profiles:{default:{Provider:"relay",RelayURL:"http://relay.example.test",RelayModel:"x"}},user}));
	for (const name of ["web","request"]) assert.doesNotMatch(code(name),/api\.openai\.com|api\.deepseek|OpenAIKey|raw\.githubusercontent/);
});

test("web panel origin, access expiry, legacy cleanup and gateway identity",async t=>{
	const s=await setup(t);
	assert.match(s.screen.headers["Content-Security-Policy"],/frame-ancestors 'none'/);
	assert.equal((await s.panel("save",example,{origin:"https://other.test"})).status,403);
	assert.equal((await s.panel("save",example,{"x-panel":"bad"})).status,403);
	assert.equal((await s.panel("save",{...example,RelayKey:"invalid"})).status,403);
	assert.equal(s.calls.length,0);
	assert.equal((await fetch(s.local+"/siri/status",{method:"POST"})).status,403);
	const key = "SiriLLMImage_"+"a".repeat(32);
	s.store.set("SiriLLM",JSON.stringify({images:[{id:"a".repeat(32),n:2}]}));
	for(const k of [key,key+"_1","SiriLLMSettings","SiriLLMSessions","SiriLLMPanelToken"]) s.store.set(k,"old");
	assert.equal((await s.panel("legacy")).status,200);
	assert(!JSON.stringify([...s.store]).includes("old"));
	const session=JSON.parse(s.store.get("SiriLLM.v2.panel"));
	s.store.set("SiriLLM.v2.panel",JSON.stringify({...session,time:0}));
	assert.equal((await s.panel("state")).status,403);
});

test("request bundle, local authenticated gateway, model dispatch and minimization", async t=>{
	const s=await setup(t);
	await s.save({});
	const response = await s.request({...ask,metadata:"sensitive-metadata"});
	assert.equal(joinDeltas(parseFrames(response.body)).json.content,"网关回答");
	assert.equal(s.modelCalls.length,1);
	const {target,init}=s.modelCalls[0];
	assert.equal(target.href,"https://api.openai.com/v1/chat/completions");
	assert.equal(init.redirect,"error");
	assert.equal(init.headers.Authorization,"Bearer "+credential);
	assert.equal(s.calls.at(-1)["auto-redirect"],false);
	assert.doesNotMatch(JSON.stringify(s.calls),/fixture-qwen|private-cookie|sensitive-metadata|fixture-credential/);
	assert.doesNotMatch(JSON.stringify([...s.store]),/样本测试|网关回答|fixture-credential/);
	assert.equal((await s.panel("forget")).status,200);
	assert.equal(s.store.get("SiriLLM.v2.client"),"");
});

test("Siri displays each reported model above the answer without adding it to history", async t=>{
	const s=await setup(t,{historySeconds:60});
	await s.save({history:true});
	let model="gpt-6.3-astra";
	s.reply=()=>Response.json({model,choices:[{message:{content:"回答"}}]});
	const first=await s.request();
	assert.equal(JSON.parse(s.modelCalls[0].init.body).model,"fixture-model");
	assert.equal(joinDeltas(parseFrames(first.body)).json.content,"ChatGPT · GPT-6.3 Astra\n\n回答");
	const session=first.body.match(/sess_[a-f0-9]{48}/)[0];
	model="gpt-5-mini-2025-08-07";
	const next=await s.request(siriBody("追问"),"chat",url.replace("responses",session+"/responses"));
	assert.equal(joinDeltas(parseFrames(next.body)).json.content,"ChatGPT · GPT-5-mini-2025-08-07\n\n回答");
	const history=JSON.parse(s.modelCalls.at(-1).init.body).messages;
	assert.equal(history.find(m=>m.role==="assistant").content,"回答");
	assert.doesNotMatch(JSON.stringify([...s.store]),/Astra|回答/);
});

test("vision keeps its original summary and composition stays free of labels",async t=>{
	const s=await setup(t);
	await s.save({compose:true,vision:true});
	s.reply=()=>Response.json({model:"gpt-6.3-astra",choices:[{message:{content:"蓝天。"}}]});
	const vision=joinDeltas(parseFrames((await s.request(visionBody(picture),"vision")).body)).json;
	assert.equal(vision.content,"ChatGPT · GPT-6.3 Astra\n\n蓝天。");
	assert.equal(vision.summary,"蓝天");
	const compose=await s.request(composeBody([{text:"写一首诗"}]),"compose");
	assert.equal(joinDeltas(parseFrames(compose.body)).json.body,"蓝天。");
});

test("no fall-through for unconfigured, disabled, unsupported, malformed or failed requests", async t=>{
	const s=await setup(t);
	assert.match((await s.request()).body,/网关/);
	await s.save({chat:false});
	for (const body of [ask,null,{},visionBody(picture),composeBody("写作")]) assert.equal((await s.request(body)).status,200);
	assert.equal(s.modelCalls.length,0);
	await s.save({});
	assert.match((await s.request(visionBody(picture),"vision")).body,/关闭/);
	assert.equal(s.modelCalls.length,0);
	for (const status of [307,401,500]) {
		s.reply=()=>new Response(credential,{status});
		const out=await s.request();
		assert.match(out.body,/停止/);
		assert(!out.body.includes(credential));
	}
	s.reply=()=>choices(credential);
	assert.match((await s.request()).body,/停止/);
	assert.equal(s.modelCalls.length,4);
});

test("compose and vision remain gated independently", async t=>{
	const s=await setup(t);
	await s.save({compose:true,vision:true});
	assert.equal(joinDeltas(parseFrames((await s.request(composeBody([{text:"写一首诗"}]),"compose")).body)).json.body,"网关回答");
	assert.match((await s.request(visionBody(picture),"vision")).body,/网关回答/);
	assert.match(s.modelCalls.at(-1).init.body,/data:image\/png/);
});

test("history requires both switches, is profile-scoped, clears and expires",async t=>{
	const s=await setup(t,{historySeconds:1});
	await s.save({history:true});
	const first=await s.request();
	const session=first.body.match(/sess_[a-f0-9]{48}/)[0];
	const next=()=>s.request(siriBody("下一个问题"),"chat",url.replace("responses",session+"/responses"));
	const last=()=>s.modelCalls.at(-1).init.body;
	await next();assert.match(last(),/样本测试/);
	await s.save({name:"other",history:true});await next();assert.doesNotMatch(last(),/样本测试/);
	await s.save({history:true});await s.panel("clear");await next();assert.doesNotMatch(last(),/样本测试/);
	await sleep(1050);await s.request(siriBody("末次"),"chat",url.replace("responses",session+"/responses"));
	assert.doesNotMatch(last(),/下一个问题/);
});

test("drawing requires inline bytes, authenticated image reads and bounded retention",async t=>{
	const s=await setup(t,{imageSeconds:1});
	await s.save({draw:true});
	let inline=false;
	s.reply=target=>target.pathname.endsWith("/images/generations") ?
		Response.json({data:[inline?{b64_json:png}:{url:"https://untrusted.example.test/img"}]}) :
		Response.json({choices:[{message:{tool_calls:[{function:{name:"generate_image",arguments:'{"prompt":"penguin"}'}}]}}]});
	assert.match((await s.request()).body,/停止/);
	assert.equal(s.modelCalls.length,2);
	inline=true;
	const output=await s.request();
	const path=output.body.match(/\/siri\/image\/[a-f0-9]{48}\.png/)[0];
	assert.equal((await fetch(s.local+path)).status,403);
	const get=()=>fetch(s.local+path,{headers:{"Tailscale-User-Login":user}});
	const img=await get();
	assert.equal(img.status,200);assert.equal(img.headers.get("cache-control"),"no-store");
	assert.equal(Buffer.from(await img.arrayBuffer()).toString("base64"),png);
	await sleep(1050);assert.equal((await get()).status,404);
});

test("the phone sends only the latest turn even when the device supplies previous conversations",async t=>{
	const s=await setup(t);
	await s.save({history:true});
	const body={input:[...siriBody("not-current").input,...ask.input]};
	await s.request(body);
	assert(!s.calls.at(-1).body.includes("not-current"));
	assert.equal(JSON.parse(s.modelCalls[0].init.body).store,false);
	assert.match((await s.request(ask,"chat",url.replace("sessions","future"))).body,/停止/);
	assert.equal(s.modelCalls.length,1);
});

test("gateway does not disclose error bodies or contact remote image URLs",async t=>{
	const s=await setup(t);
	const input={feature:"chat",session:"",name:"default",messages:[{role:"user",parts:[{type:"text",text:"test"}]}]};
	const post=body=>fetch(s.local+"/siri/ask",{method:"POST",headers:{"Tailscale-User-Login":user,"X-Siri-Client":"2","Content-Type":"application/json"},body:JSON.stringify(body)});
	s.reply=()=>Response.json({error:{message:credential}});
	const result=await post(input);
	assert.equal(result.status,502);
	assert.equal(await result.text(),'{"ok":false}');
	assert.equal((await post({...input,name:"absent"})).status,502);
	assert.equal((await post({...input,photos:true,messages:[{role:"user",parts:[{type:"image",mime:"image/png",data:"https://untrusted.test/photo"}]}]})).status,502);
	assert.equal(s.modelCalls.length,1);
});

test("device authorization is bound to the public gateway and omitted from panel responses",async t=>{
	const s=await setup(t);
	const device = "sr_" + "c".repeat(64);
	const cfg = {...example,origin:"https://siri.cw-info.top",device};
	assert.equal((await s.panel("save",{...cfg,origin:example.origin})).status,403);
	assert.equal((await s.panel("save",{...cfg,device:"sk-wrong"})).status,403);
	const saved = await s.panel("save",cfg);
	assert.equal(saved.status,200);
	assert(!saved.body.includes(device));
	assert(!(await s.panel("state")).body.includes(device));
	assert.equal((await s.panel("save",{...cfg,device:""})).status,200);
	await s.request();
	assert.equal(s.calls.at(-1).headers.Authorization,"Bearer "+device);
	assert(!s.calls.at(-1).body.includes(device));
	await s.panel("forget");
	assert(!JSON.stringify([...s.store]).includes(device));
});


test("confirmed pairing uses the fixed endpoint and keeps all credentials out of the panel",async t=>{
	const ticket="p_"+"a".repeat(48), credential="sr_"+"b".repeat(64);
	const s=await setup(t,{pair:{ok:true,credential,configured:true,persistent:true}});
	assert.equal((await s.panel("pair",{ticket:"invalid"})).status,403);
	assert.equal((await s.panel("pair",{ticket},{"x-panel":"bad"})).status,403);
	assert.equal(s.calls.length,0);
	const response=await s.panel("pair",{ticket,origin:"https://other.example",name:"other",vision:true});
	assert.equal(response.status,200);
	assert.match(response.body,/长期有效/);
	assert(!response.body.includes(credential)&&!response.body.includes(ticket));
	assert.equal(s.calls.length,1);
	assert.equal(s.calls[0].url,"https://siri.cw-info.top/siri/pair");
	assert.deepEqual(JSON.parse(s.calls[0].body),{ticket});
	assert.equal(s.calls[0].headers.Authorization,undefined);
	const saved=JSON.parse(s.store.get("SiriLLM.v2.client"));
	assert.equal(saved.device,credential);
	assert.equal(saved.name,"default");
	assert.equal(saved.chat,true);
	assert.equal(saved.vision,false);
	assert(!JSON.stringify([...s.store]).includes(ticket));
	assert(!(await s.panel("state")).body.includes(credential));
});


test("settings host is resolvable separately and its probe never issues credentials",async t=>{
	const s=await setup(t);
	assert.equal(PANEL,"https://siri-panel.cw-info.top");
	for (const origin of [PANEL,PANEL+":8443"]) assert.throws(()=>config({...example,origin}));
	const before=JSON.stringify([...s.store]);
	const ready=await s.run("web",{method:"GET",url:PANEL+"/ready"});
	assert.equal(ready.status,200);
	const {version}=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
	assert.equal(ready.body,"ready-"+version);
	assert.equal(ready.headers["Access-Control-Allow-Origin"],"https://siri.cw-info.top");
	assert.equal(ready.headers["Cache-Control"],"no-store");
	assert.equal(JSON.stringify([...s.store]),before);
	assert.equal(s.calls.length,0);
	const guide=readFileSync(new URL("../gateway/setup.html",import.meta.url),"utf8");
	assert(guide.includes(PANEL+"/") && guide.includes(ready.body));
	assert(!guide.includes("siri-llm.invalid"));
	assert.equal((await s.run("web",{method:"GET",url:"https://siri.cw-info.top/ready"})).status,403);
	assert.equal((await s.panel("pair",{ticket:"p_"+"f".repeat(48)},{origin:"https://siri.cw-info.top"})).status,403);
});

test("managed drawing uses one image request only for an enabled command and keeps Astra chat tool-free",async t=>{
	const profile={...openai,OpenAIModel:"gpt-6.3-astra",ImageModel:"gpt-image-2.6-flare",DirectDrawing:true};
	const s=await setup(t,{profiles:{default:profile}});
	const draw=()=>s.request(siriBody("问千问，帮我画一张白底红苹果的插画"));
	await s.save({});
	assert.match((await draw()).body,/允许绘图/);
	assert.equal(s.modelCalls.length,0);
	await s.save({draw:true});
	for(const text of ["生成一段关于绘画的演讲稿","怎么画一张苹果的图？","画一张苹果的图需要多少钱","画一张图的提示词","你好"]){
		assert.match((await s.request(siriBody(text))).body,/网关回答/);
		const {target,init}=s.modelCalls.at(-1);
		assert.equal(target.pathname,"/v1/chat/completions");
		assert.equal(JSON.parse(init.body).tools,undefined);
	}
	s.reply=()=>Response.json({data:[{b64_json:png}]});
	assert.match((await draw()).body,/image_generator_image/);
	assert.equal(s.modelCalls.length,6);
	const {target,init}=s.modelCalls.at(-1);
	assert.equal(target.href,"https://api.openai.com/v1/images/generations");
	assert.deepEqual(JSON.parse(init.body),{model:"gpt-image-2.6-flare",prompt:"画一张白底红苹果的插画",n:1,quality:"low",complexity:"low",output_format:"jpeg"});
	s.reply=()=>new Response("do not expose this",{status:401});
	assert.match((await draw()).body,/停止/);
	assert.equal(s.modelCalls.length,7);
});

test("dictated drawing commands survive punctuation, polite requests and multiple text fragments",async t=>{
	const s=await setup(t,{profiles:{default:{...openai,DirectDrawing:true}}});
	await s.save({draw:true});
	s.reply=()=>Response.json({data:[{b64_json:png}]});
	for(const input of [
		"画一张闪电和下雨的图片",
		"问千问，帮我画一张闪电和下雨的图片？",
		"你能不能帮我，画一张闪电和下雨的图片吗？",
		"我想让你给我画一张闪电和下雨的图片。",
		"问千问，画图：闪电和下雨的场景",
		[{text:"问千问，帮我画一张"},{text:"闪电和下雨的图片"}],
	]){
		const count=s.modelCalls.length;
		assert.match((await s.request(siriBody(input))).body,/image_generator_image/);
		assert.equal(s.modelCalls.length,count+1);
		const {target,init}=s.modelCalls.at(-1);
		assert.equal(target.pathname,"/v1/images/generations");
		assert.match(JSON.parse(init.body).prompt,/闪电和下雨/);
	}
});

test("spoken status is free and drawing advice does not trigger a billed request",async t=>{
	const s=await setup(t,{profiles:{default:{...openai,DirectDrawing:true}}});
	const check=()=>s.request(siriBody("问千问，检查绘图状态。"));
	await s.save({});
	assert.match((await check()).body,/未开启绘图/);
	await s.save({draw:true});
	assert.match((await check()).body,/手机绘图已开启/);
	assert.match((await s.request(siriBody("你能画图吗？"))).body,/本次未生成图片/);
	assert.equal(s.modelCalls.length,0);
	for(const input of ["怎么画一张闪电图？","帮我画一张图要多少钱？","不要画图","帮我画一张雨景的提示词"]){
		await s.request(siriBody(input));
		const {target,init}=s.modelCalls.at(-1);
		assert.equal(target.pathname,"/v1/chat/completions");
		assert.doesNotMatch(init.body,/你不能直接画图/);
	}
});

test("GPT can hand an indirect request to the image model, exactly once per turn",async t=>{
	const s=await setup(t,{profiles:{default:{...openai,DirectDrawing:true}}});
	const words="我想要一张有闪电和暴雨的海报，帮我做出来";
	const prompt="城市夜晚，闪电划过乌云，暴雨倾盆，竖版海报";
	await s.save({draw:true});
	s.reply=target=>target.pathname.endsWith("/images/generations") ? Response.json({data:[{b64_json:png}]})
		: choices(JSON.stringify({action:"draw",text:prompt,evidence:words}));
	const output=await s.request(siriBody(words));
	assert.match(output.body,/image_generator_image/);
	assert.deepEqual(s.modelCalls.map(c=>c.target.pathname),["/v1/chat/completions","/v1/images/generations"]);
	const chat=JSON.parse(s.modelCalls[0].init.body);
	assert.equal(chat.response_format.json_schema.strict,true);
	assert.equal(chat.tools,undefined);
	assert.equal(chat.store,false);
	assert.equal(JSON.parse(s.modelCalls[1].init.body).prompt,prompt);
	assert(!JSON.stringify([...s.store]).includes(prompt));
	s.reply=()=>choices(JSON.stringify({action:"answer",text:"普通回答",evidence:""}));
	assert.equal(joinDeltas(parseFrames((await s.request()).body)).json.content,"普通回答");
	assert.equal(s.modelCalls.length,3);
});

test("never dispatch from invented evidence, quoted instructions, a disabled switch, photos or history",async t=>{
	const s=await setup(t,{profiles:{default:{...openai,DirectDrawing:true}},historySeconds:60});
	const request="这是一段绘图提示词";
	s.reply=()=>choices(JSON.stringify({action:"draw",text:"invalid",evidence:request}));
	await s.save({draw:true,vision:true,history:true});
	for(const input of [siriBody("介绍下雨时的安全常识"),siriBody(request),siriBody("不要生成，"+request)]){
		assert.match((await s.request(input)).body,/未能确认/);
	}
	await s.request(visionBody(picture),"vision");
	assert.equal(JSON.parse(s.modelCalls.at(-1).init.body).response_format,undefined);
	s.reply=()=>choices(JSON.stringify({action:"answer",text:"问候",evidence:""}));
	const first=await s.request(siriBody("早上好"));
	const session=first.body.match(/sess_[a-f0-9]{48}/)[0];
	await s.request(siriBody("再说一句"),"chat",url.replace("responses",session+"/responses"));
	assert.equal(JSON.parse(s.modelCalls.at(-1).init.body).response_format,undefined);
	await s.save({draw:false});
	await s.request(siriBody("我想要一张海报"));
	assert.equal(JSON.parse(s.modelCalls.at(-1).init.body).response_format,undefined);
	assert(s.modelCalls.every(call=>call.target.pathname==="/v1/chat/completions"));
});
