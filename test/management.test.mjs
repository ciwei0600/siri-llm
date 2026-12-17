import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { writeFileSync, mkdtempSync, readFileSync, statSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { management } from "../gateway/manage.mjs";
import { createGateway } from "../gateway/service.mjs";
import { fakePng } from "./helpers.mjs";
import { config } from "../src/mobile.mjs";

test("private administration, verified model, scoped device, expiry, rotation and removal",async t=>{
	const directory=mkdtempSync(join(tmpdir(),"siri-gateway-"));
	const user="owner@example.test", origin="https://admin.example.test:9443";
	let clock=Date.now(), modelCalls=0;
	const admin=management({directory,user,origin,imageModel:"gpt-image-2.6-flare",now:()=>clock,transport:async (url,options)=>{
		assert.equal(options.redirect,"error");
		assert.equal(url,"https://api.openai.com/v1/models/gpt-5-mini");
		return Response.json({id:"gpt-5-mini"});
	}});
	const server=createGateway({user,admin,profiles:admin.profiles(),transport:async(target,init)=>{
		if(target.pathname==="/v1/images/generations"){
			assert.equal(JSON.parse(init.body).model,"gpt-image-2.6-flare");
			return Response.json({data:[{b64_json:Buffer.from(fakePng(30,20)).toString("base64")}]});
		}
		modelCalls++;
		return Response.json({choices:[{message:{content:"verified"}}]});
	}});
	server.listen(0,"127.0.0.1");
	await once(server,"listening");
	t.after(()=>{
		server.closeAllConnections();server.close();
		for(const name of ["provider.json","device.json"]) {
			try{unlinkSync(join(directory,name))}catch(e){ if(e.code!=="ENOENT") throw e; }
		}
		rmdirSync(directory);
	});
	const url="http://127.0.0.1:"+server.address().port;
	const login={"tailscale-user-login":user,host:new URL(origin).host};
	const {request}=await import("node:http");
	const send=(path,headers={},body=null)=>new Promise((resolve,reject)=>{
		const req=request(url+path,{method:body?"POST":"GET",headers},res=>{
			let text="";res.on("data",v=>text+=v);res.on("end",()=>resolve({code:res.statusCode,text}));
		});
		req.on("error",reject);req.end(body?JSON.stringify(body):undefined);
	});
	assert.equal((await send("/")).code,403);
	assert.equal((await send("/",{...login,"x-siri-public":"1"})).code,403);
	const page=await send("/",login);
	assert.equal(page.code,200);
	const token=page.text.match(/"X-Admin":"([a-f0-9]{64})"/)[1];
	const manage=(op,data={})=>send("/admin/"+op,{...login,origin,"content-type":"application/json","x-admin":token},data);
	const phone=(device,op="status")=>send("/siri/"+op,{"x-siri-public":"1","content-type":"application/json","x-siri-client":"2",authorization:"Bearer "+device},
		{name:"default",feature:"chat",session:"",messages:[{role:"user",parts:[{type:"text",text:"mock"}]}]});
	assert.equal((await manage("model",{model:"m",key:"invalid"})).code,400);
	assert.equal((await send("/admin/issue",login,{})).code,403);
	const issue=async()=>JSON.parse((await manage("issue")).text).credential;
	const first=await issue();
	const grantId=async()=>JSON.parse((await manage("status")).text).grantId;
	const firstId=await grantId();
	assert.match(firstId,/^[0-9a-f]{32}$/);
	assert.throws(()=>config({name:"default",origin:"https://different.example.test",device:first}));
	assert.equal((await phone(first,"ask")).code,503);
	assert.equal((await phone("invalid")).code,403);
	const key="sk-"+"fixture".repeat(5);
	const saved=await manage("model",{key,model:"gpt-5-mini"});
	assert.equal(saved.code,200);
	assert(!saved.text.includes(key));
	assert.equal(statSync(join(directory,"provider.json")).mode & 0o777,0o600);
	assert(!readFileSync(join(directory,"device.json"),"utf8").includes(first));
	assert.match((await phone(first,"ask")).text,/verified/);
	// Opening the setup page never consumes a ticket. Only the local module may claim it.
	const pub={"x-siri-public":"1"};
	const guide=await send("/setup",pub);
	assert.equal(guide.code,200);
	assert.match(guide.text,/shadowrocket:\/\/install\?module=/);
	assert.doesNotMatch(guide.text,/sr_[a-f0-9]{64}|p_[a-f0-9]{48}/);
	const invite=async()=>{
		const {pairing,credential,pendingUntil}=JSON.parse((await manage("pair")).text);
		assert.equal(credential,undefined);
		assert.equal(pendingUntil,clock+300000);
		assert.match(pairing.url,/^https:\/\/siri\.cw-info\.top\/setup#pair=p_[a-f0-9]{48}$/);
		assert(pairing.rows.every(row=>row.length===pairing.rows.length&&/^[01]+$/.test(row)));
		return pairing.url.split("=")[1];
	};
	const claim=(ticket,headers={})=>send("/siri/pair",{...pub,"content-type":"application/json","x-siri-client":"2",...headers},{ticket});
	const old=await invite();
	assert(!(await manage("status")).text.includes(old));
	clock+=300000;
	assert.equal((await claim(old)).code,403);
	const cancel=await invite();
	await manage("cancel");
	assert.equal((await claim(cancel)).code,403);
	const replaced=await invite();
	const valid=await invite();
	assert.equal((await claim(replaced)).code,403);
	assert.equal((await phone(first)).code,200);
	assert.equal((await claim(valid,{origin:"https://untrusted.example"})).code,403);
	assert.equal((await claim(valid,{"x-siri-client":"1"})).code,403);
	assert.equal((await send("/setup",pub)).code,200);
	const replies=await Promise.all([claim(valid),claim(valid)]);
	assert.deepEqual(replies.map(r=>r.code).sort(),[200,403]);
	const paired=JSON.parse(replies.find(r=>r.code===200).text);
	assert.equal(paired.configured,true);
	assert.equal(paired.persistent,true);
	assert.notEqual(await grantId(),firstId);
	clock+=365*86400_000;
	assert.match(paired.credential,/^sr_[a-f0-9]{64}$/);
	assert.equal((await phone(paired.credential)).code,200);
	assert.equal((await phone(first)).code,403);
	assert.equal((await claim(valid)).code,403);
	const disk=readFileSync(join(directory,"device.json"),"utf8");
	assert(!disk.includes(valid)&&!disk.includes(paired.credential));
	const generated=await send("/siri/ask",{...pub,"content-type":"application/json","x-siri-client":"2",authorization:"Bearer "+paired.credential},
		{name:"default",feature:"chat",session:"",draw:true,messages:[{role:"user",parts:[{type:"text",text:"画一张红苹果的插画"}]}]});
	const image=JSON.parse(generated.text).result.image;
	const recent=JSON.parse((await manage("status")).text).recent;
	assert.deepEqual(Object.keys(recent).sort(),["at","draw","state"]);
	assert.equal(recent.state,"图片已生成");
	assert.equal(recent.draw,true);
	assert.equal(JSON.parse((await phone(paired.credential)).text).recent,undefined);
	assert.equal((await send(image.path,pub)).code,200);
	assert.equal((await send(image.path,login)).code,404);
	const second=await issue();
	assert.equal(JSON.parse((await manage("status")).text).recent,undefined);
	assert.equal((await send(image.path,pub)).code,403);
	assert.equal((await phone(first)).code,403);
	assert.equal((await phone(second)).code,200);
	clock+=365*86400_000;
	assert.equal((await phone(second)).code,200);
	assert.equal((await phone(paired.credential)).code,403);
	const third=await issue();
	const revoked=await invite();
	await manage("revoke");
	assert.equal(await grantId(),null);
	assert.equal((await claim(revoked)).code,403);
	assert.equal((await phone(third)).code,403);
	await manage("disable");
	assert.equal((await phone(await issue(),"ask")).code,503);
	assert.equal(modelCalls,1);
});

test("only live legacy credentials migrate and survive a restart past the old deadline", t=>{
	const directory=mkdtempSync(join(tmpdir(),"siri-legacy-"));
	const file=join(directory,"device.json");
	t.after(()=>{unlinkSync(file);rmdirSync(directory)});
	let clock=Date.now();
	const token="sr_"+"a".repeat(64);
	const digest=createHash("sha256").update(token).digest("hex");
	const start=()=>management({directory,user:"owner",origin:"https://admin.example.test",now:()=>clock});
	for(const record of [null,{digest},{digest,until:clock},{digest,until:clock-1},{digest,until:"never"},
		{digest:"broken",until:clock+1},{digest,persistent:false,until:clock+10}]){
		writeFileSync(file,JSON.stringify(record));
		assert.equal(start().authorized("Bearer "+token),false);
	}
	writeFileSync(file,JSON.stringify({digest,until:clock+1}));
	assert(start().authorized("Bearer "+token));
	const saved=JSON.parse(readFileSync(file,"utf8"));
	assert.equal(saved.digest,digest);
	assert.equal(saved.persistent,true);
	assert(!("until" in saved));
	assert.equal(statSync(file).mode & 0o777,0o600);
	clock+=365*86400_000;
	const restarted=start();
	assert(restarted.authorized("Bearer "+token));
	assert(!restarted.authorized("Bearer sr_"+"b".repeat(64)));
	assert.deepEqual(JSON.parse(readFileSync(file,"utf8")),saved);
});
