import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {PANEL} from "../src/mobile.mjs";

const source=readFileSync(new URL("../gateway/setup.html",import.meta.url),"utf8").match(/<script nonce="__NONCE__">([\s\S]*?)<\/script>/)[1];
const invite="#pair=p_"+"a".repeat(48);
function wizard(hash=invite){
	const events={},timers=new Map(),requests=[],destinations=[],nodes={};
	const element=id=>nodes[id]??={getAttribute:()=>"?module=fixture",setAttribute(){},removeAttribute(){}};
	const listen=(name,fn)=>{events[name]=fn};
	const document={hidden:false,getElementById:element,addEventListener:listen,
		querySelectorAll:selector=>Array.from({length:4},(_,i)=>element(selector+i))};
	const location={hash,replace:url=>destinations.push(url)};
	const run=vm.runInNewContext(source,{
		window:{addEventListener:listen},document,location,AbortController,
		history:{replaceState:(_state,_title,path)=>{assert.equal(path,"/setup");location.hash=""}},
		setTimeout:(fn,ms)=>{timers.set(ms,fn);return fn},
		clearTimeout:fn=>{for(const [ms,f] of timers)if(f===fn)timers.delete(ms)},
		fetch:(url,options)=>new Promise(resolve=>requests.push({url,options,reply:state=>resolve({ok:true,text:async()=>state})})),
	});
	assert.equal(location.hash,"");
	return {run,document,nodes,requests,destinations,events,tick:ms=>timers.get(ms)()};
}

test("compatible panels open confirmation only after a credential-free probe",async()=>{
	for(const version of ["2.2.1","2.3.0","2.3.1","2.4.0","2.4.1","2.5.0","2.5.1"]){
		const w=wizard();
		assert.deepEqual(w.destinations,[]);
		const {url,options,reply}=w.requests[0];
		assert.equal(url,PANEL+"/ready");
		assert.equal(options.credentials,"omit");
		assert.equal(options.redirect,"error");
		assert.equal(options.cache,"no-store");
		assert(!options.body&&!options.headers&&!options.method);
		reply("ready-"+version);
		await w.run;
		assert.deepEqual(w.destinations,[PANEL+"/"+invite]);
		assert.equal(w.requests.length,1);
	}
});

test("no automatic navigation for plain, invalid or locally expired links",async()=>{
	for(const hash of ["","#inactive",invite+"&x",invite]){
		const w=wizard(hash);
		if(hash===invite)w.tick(300000);
		w.requests[0].reply("ready-2.4.0");
		await w.run;
		assert.deepEqual(w.destinations,[]);
		assert(w.nodes.guide.hidden);
		if(hash===invite)assert.match(w.nodes.pairNote.textContent,/过期/);
	}
});

test("ignore stale readiness and retain the current step across failed checks until resume",async()=>{
	const w=wizard();
	w.document.hidden=true;
	w.events.visibilitychange();
	assert(w.requests[0].options.signal.aborted);
	w.document.hidden=false;
	w.events.visibilitychange();
	const resumed=w.tick(450);
	w.requests[0].reply("ready-2.4.0");
	await w.run;
	assert.deepEqual(w.destinations,[]);
	w.requests[1].reply("inactive");
	await resumed;
	assert(!w.nodes.guide.hidden);
	w.nodes.next.onclick();
	const retry=w.nodes.check.onclick();
	w.requests[2].reply("ready-unknown");
	await retry;
	assert(!w.nodes.article1.hidden);
	assert.deepEqual(w.destinations,[]);
	w.events.pageshow({persisted:true});
	const again=w.tick(450);
	w.requests[3].reply("ready-2.3.1");
	await again;
	assert.deepEqual(w.destinations,[PANEL+"/"+invite]);
});
