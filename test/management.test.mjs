import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, statSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { management } from "../gateway/manage.mjs";
import { createGateway } from "../gateway/service.mjs";
import { config } from "../src/mobile.mjs";

test("private administration, verified model, scoped device, expiry, rotation and removal",async t=>{
	const directory=mkdtempSync(join(tmpdir(),"siri-gateway-"));
	const user="owner@example.test", origin="https://admin.example.test:9443";
	let clock=Date.now(), modelCalls=0;
	const admin=management({directory,user,origin,now:()=>clock,transport:async (url,options)=>{
		assert.equal(options.redirect,"error");
		assert.equal(url,"https://api.openai.com/v1/models/gpt-5-mini");
		return Response.json({id:"gpt-5-mini"});
	}});
	const server=createGateway({user,admin,profiles:admin.profiles(),transport:async()=>{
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
	const second=await issue();
	assert.equal((await phone(first)).code,403);
	assert.equal((await phone(second)).code,200);
	clock+=7*86400_000;
	assert.equal((await phone(second)).code,403);
	const third=await issue();
	await manage("revoke");
	assert.equal((await phone(third)).code,403);
	await manage("disable");
	assert.equal((await phone(await issue(),"ask")).code,503);
	assert.equal(modelCalls,1);
});
