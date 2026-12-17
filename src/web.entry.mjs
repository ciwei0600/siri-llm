import { PANEL, current, config, save, switches, eraseLegacy, gateway, finish } from "./mobile.mjs";
import { headerOf } from "./headers.mjs";

// Runs inside the intercepted local page. All variable data is assigned via DOM properties.
function pageClient(token) {
	const el = id => document.getElementById(id);
	const toggles = [...document.querySelectorAll("input[type=checkbox]")];
	const msg = text => { el("status").textContent = text; };
	function show(value) {
		el("origin").value = value?.origin || "https://siri.cw-info.top";
		el("device").value = "";
		el("device").placeholder = value?.paired ? "已配置，留空沿用" : "sr_…";
		el("name").value = value?.name || "default";
		for (const box of toggles) box.checked = value ? value[box.id] === true : box.id === "chat";
	}
	let ticket = location.hash.slice(1).match(/^pair=(p_[a-f0-9]{48})$/)?.[1];
	if (location.hash) history.replaceState(null,"","/");
	async function action(op) {
		if (op === "pair") {
			if (!ticket) return;
			const button = el("pair");
			button.disabled = true;
			try {
				const response = await fetch("/pair",{method:"POST",credentials:"omit",redirect:"error",cache:"no-store",
					headers:{"Content-Type":"application/json","X-Panel":token},body:JSON.stringify({ticket})});
				if (!response.ok) throw new Error();
				const data = await response.json();
				show(data.value);
				el("pairText").textContent = data.message;
				button.hidden = true;
				ticket = "";
				msg(data.message);
			} catch {
				el("pairText").textContent = "导入失败。请检查网络，或在 Mac 重新生成二维码。";
				button.disabled = false;
			}
			return;
		}
		if (op === "clear" && !confirm("清除当前网关内存中所有配置的会话和图片？")) return;
		if (op === "forget" && !confirm("清除手机上的网关设置？网关缓存按原期限过期。")) return;
		if (op === "legacy" && !confirm("清除旧版在小火箭中记录的密钥、设置、历史、已索引图片和统计？此操作不可恢复。")) return;
		const settings = { origin: el("origin").value.trim().replace(/\/+$/, ""), name: el("name").value.trim() };
		const device = el("device").value.trim();
		if (device && !/^sr_[a-f0-9]{64}$/.test(device)) return msg("请只粘贴 Mac 签发的设备凭证，不能使用 API Key。");
		if (device) settings.device = device;
		for (const box of toggles) settings[box.id] = box.checked;
		if (op === "save" && !confirm("允许将已开启的 Siri 请求发送至 " + settings.origin + " ？")) return;
		const body = op === "save" || op === "test" ? settings : {};
		msg("正在处理…");
		try {
			const response = await fetch("/" + op, { method:"POST", credentials:"omit", redirect:"error", cache:"no-store",
				headers:{"Content-Type":"application/json","X-Panel":token}, body:JSON.stringify(body) });
			if (!response.ok) throw new Error();
			const data = await response.json();
			if (op === "state" || op === "forget" || op === "save") show(data.value);
			msg(data.message);
		} catch { msg("操作未完成，请检查地址、访问权限和网关配置，或刷新面板。"); }
	}
	for (const button of document.querySelectorAll("button")) button.onclick = () => action(button.id);
	action("state").then(()=>{
		if (ticket) el("invite").hidden=false;
	});
}

const KEY = "SiriLLM.v2.panel";
function panel() {
	if (typeof globalThis.crypto?.getRandomValues !== "function") return finish(503,"小火箭缺少安全随机数支持，请检查 WebView 脚本引擎并更新小火箭。");
	const bytes = new Uint8Array(24);
	globalThis.crypto.getRandomValues(bytes);
	const token = Array.from(bytes, n => n.toString(16).padStart(2,"0")).join("");
	if (!$persistentStore.write(JSON.stringify({token, time:Date.now()}), KEY)) throw new Error();
	const labels = ["Siri 对话","写作工具","视觉智能及照片发送","允许绘图","短时文字续聊"];
	const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Siri 大模型 · 小火箭</title>
<style nonce="${token}">
:root{color-scheme:light dark;font:16px -apple-system,system-ui}body{background:light-dark(#f2f5f7,#101519);max-width:28rem;margin:2rem auto;padding:0 1rem}
section{background:light-dark(white,#1c252d);padding:1rem;border-radius:18px;margin-bottom:1rem}label{display:block;line-height:2.3}
input:not([type=checkbox]){box-sizing:border-box;width:100%;border:1px solid #8998a6;padding:.65rem;border-radius:10px;font:inherit}
input[type=checkbox]{float:right;width:1.3rem;height:1.3rem;accent-color:#007669}button{font:inherit;border:none;padding:.72rem .9rem;border-radius:12px;margin:3px;background:#007669;color:white}p,small{line-height:1.55}#legacy,#forget{background:#903839}#status{overflow-wrap:anywhere}</style>
<h1>Siri 大模型</h1><p>小火箭 · v${__VERSION__}　仅填写自己的 HTTPS 网关，请勿输入 OpenAI Key。</p>
<section id="invite" hidden><strong>导入 Siri 配置</strong><p id="pairText">将连接 siri.cw-info.top，使用 default，仅开启 Siri 对话。确认后会替换本机配置和原设备授权。</p><button id="pair">确认导入</button></section>
<section><label>网关地址<input id="origin" type="url" placeholder="https://gateway.example.com" autocomplete="off" autocapitalize="none"></label>
<label>服务端配置名<input id="name" value="default" maxlength="32" autocapitalize="none"></label>
<label>设备凭证<input type="password" id="device" autocomplete="off" placeholder="sr_…" spellcheck="false"></label>
<small>公网入口使用。小火箭将保存此凭证，可在 Mac 管理页撤销。</small></section>
<section>${switches.map((s,i)=>'<label><input type="checkbox" id="'+s+'">'+labels[i]+'</label>').join("")}
<small>绘图会额外计费。开启后说「问千问，帮我画一张红苹果的插画」。图片暂存不超过一分钟。续聊需网关开启，最多保留十分钟。</small></section>
<button id="test">检查网关</button><button id="save">验证并保存</button><p role="status" id="status"></p>
<section><button id="clear">清除网关缓存</button><button id="forget">清除本机配置</button><button id="legacy">清除旧版数据</button></section>
<script nonce="${token}">(${pageClient.toString()})("${token}")</script></html>`;
	return finish(200,html,"text/html",{
		"Content-Security-Policy": "default-src 'none'; connect-src 'self'; script-src 'nonce-"+token+"'; style-src 'nonce-"+token+"'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
		"X-Frame-Options":"DENY",
	});
}
function json(message, value) {
	const visible = value ? {origin:value.origin,name:value.name,paired:Boolean(value.device)} : null;
	if (visible) for (const key of switches) visible[key] = value[key];
	return finish(200,JSON.stringify({message,value:visible}),"application/json");
}
async function route() {
	const {url,method,headers,body} = $request;
	if (url === PANEL+"/ready" && method === "GET") {
		return finish(200,"ready-"+__VERSION__,"text/plain",{"Access-Control-Allow-Origin":"https://siri.cw-info.top"});
	}
	if (url === PANEL+"/" && method === "GET") return panel();
	const site = headerOf(headers,"sec-fetch-site");
	if (!url.startsWith(PANEL+"/") || method !== "POST" || headerOf(headers,"origin") !== PANEL || (site && site !== "same-origin")) throw new Error();
	const { token, time } = JSON.parse($persistentStore.read(KEY) || "{}");
	const age = Date.now() - time;
	if (!token || token !== headerOf(headers,"x-panel") || !(age >= 0 && age < 300000)) throw new Error();
	const op = url.slice(PANEL.length+1);
	if (op === "pair") {
		const { ticket } = JSON.parse(body);
		if (typeof ticket !== "string" || !/^p_[a-f0-9]{48}$/.test(ticket)) throw new Error();
		const settings = {origin:"https://siri.cw-info.top", name:"default", chat:true};
		const result = await gateway(settings,"pair",{ticket});
		if (typeof result.credential !== "string" || !result.credential) throw new Error();
		const value = config({...settings,device:result.credential});
		save(value);
		const message = result.persistent === true ? "已导入，设备授权长期有效。" : "已导入。";
		return json(message + (result.configured ? "可以试用 Siri 了。" : "请在 Mac 配置模型后使用 Siri。"),value);
	}
	if (op === "state") return json("面板五分钟内有效。",current());
	if (op === "legacy") { eraseLegacy(); return json("已清除旧版记录。请同时在服务商处撤销旧密钥。"); }
	if (op === "forget") { save(null); return json("已清除本机配置。", null); }
	if (op === "clear") { await gateway(current(),"clear"); return json("已清除网关缓存。"); }
	if (!["save","test"].includes(op)) throw new Error();
	const value = config(JSON.parse(body));
	const prev = current();
	if (prev?.device && !value.device && value.origin === prev.origin) value.device = prev.device;
	const status = await gateway(value,"status");
	if (Array.isArray(status.names) && !status.names.length) return json("授权已验证，请在 Mac 管理页先配置模型。",prev);
	if (!Array.isArray(status.names) || !status.names.includes(value.name)) throw new Error();
	if (op === "save") save(value);
	const draw = !value.draw ? "绘图已关闭。" : !Array.isArray(status.drawing) ? "" :
		status.drawing.includes(value.name) ? "已配置绘图模型。" : "网关尚未配置绘图模型。";
	return json((op === "save" ? "已保存。" : "网关可用，未调用模型。") + draw + " 续聊时限 " + Number(status.historySeconds) + " 秒。",value);
}
route().catch(() => finish(403,"面板不可用或授权过期，操作已停止。"));
