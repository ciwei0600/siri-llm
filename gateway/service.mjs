import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { defaultSystemPrompt, resolveConfig } from "../src/config.mjs";
import { buildRequest, parseResponse } from "../src/llm.mjs";
import { buildImageRequest, IMAGE_TOOL, inspectImage, parseImageResponse } from "../src/image.mjs";
import { composeSystem, splitCompose } from "../src/compose.mjs";
import { visionSummary } from "../src/vision.mjs";
import { drawingIntent, drawingFormat, drawingInstruction, readDecision } from "./drawing.mjs";
import { describeNow } from "../src/now.mjs";

const id = () => randomBytes(24).toString("hex");
const profileName = /^[a-z][a-z0-9_-]{0,31}$/;
function check(condition) {
	if (!condition) throw new Error("invalid gateway configuration or input");
}

// Only operator configuration chooses the upstream host, credentials and model.
function profile(args) {
	check(args && typeof args.Provider === "string");
	const cfg = resolveConfig(args);
	cfg.directDrawing = args.DirectDrawing === true;
	cfg.plainSystem = args.SystemPrompt || defaultSystemPrompt(false);
	if (cfg.directDrawing) {
		cfg.drawingSystem = defaultSystemPrompt(false,drawingInstruction);
	}
	check(cfg.ok && (!cfg.image || cfg.image.ok));
	for (const item of [cfg, cfg.image].filter(Boolean)) {
		const url = new URL(item.baseURL);
		check(url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash);
		check(!item.headers && !item.userAgent);
	}
	return cfg;
}

async function read(stream, limit) {
	const chunks = [];
	let length = 0;
	for await (const chunk of stream) {
		length += chunk.length;
		check(length <= limit);
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString("utf8");
}

async function upstream(transport, request, cfg, signal, drawing = false) {
	const url = new URL(request.url);
	check(url.protocol === "https:" && url.origin === new URL(cfg.baseURL).origin);
	const response = await transport(url, { method: "POST", headers: request.headers, body: request.body, redirect: "error", signal });
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error("provider unavailable");
	}
	const body = await read(response.body, drawing ? 13_000_000 : 1_000_000);
	return drawing ? parseImageResponse(response.status, body) : parseResponse(response.status, body);
}

function modelHeading(provider, model) {
	if (provider !== "openai") return "模型 · " + model;
	// Preserve snapshot dates and unfamiliar IDs exactly as reported.
	const label = model.replace(/^gpt-(\d+(?:\.\d+)*)(?=-|$)/, "GPT-$1")
		.replace(/-astra(?=-|$)/, " Astra");
	return "ChatGPT · " + label;
}

const drawingHelp = "请说「问千问，画图：闪电和下雨的场景」。每次生成一张图片，单独计费。";
const drawingOff = "手机未开启绘图。请在小火箭的 Siri 本机设置页勾选「允许绘图」，点「验证并保存」后再试。";

// Never proxy a client-supplied body, header, model name, URL or tool definition.
function cleanMessages(messages, allowImages) {
	check(Array.isArray(messages) && messages.length > 0 && messages.length <= 24 && messages.at(-1).role === "user");
	return messages.map(({ role, parts }) => {
		check(["user","assistant"].includes(role) && Array.isArray(parts) && parts.length > 0 && parts.length <= 20);
		return { role, parts: parts.map(({type, text, mime, data}) => {
			if (type === "text") {
				check(typeof text === "string" && text.length <= 64_000);
				return { type, text };
			}
			check(type === "image" && allowImages && role === "user" && /^image\/(png|jpeg|webp)$/.test(mime));
			check(typeof data === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(data));
			check(inspectImage(Buffer.from(data, "base64")).mime === mime);
			return { type, mime, data };
		}) };
	});
}

// Items exist only in RAM. Removal is timer-driven and also checked at read time.
function temporaryMap(capacity, ttl) {
	const items = new Map();
	function remove(key) {
		clearTimeout(items.get(key)?.timer);
		items.delete(key);
	}
	return {
		clear() { for (const key of items.keys()) remove(key); },
		get(key) {
			const item = items.get(key);
			if (item && item.expires <= Date.now()) remove(key);
			return items.get(key)?.value;
		},
		put(key, value) {
			remove(key);
			if (items.size >= capacity) remove(items.keys().next().value);
			const timer = setTimeout(remove, ttl, key).unref();
			items.set(key, { value, timer, expires: Date.now() + ttl });
		},
	};
}

export function createGateway({ user, profiles, admin = null, transport = fetch, historySeconds = 0, imageSeconds = 60 }) {
	check(typeof user === "string" && /^[^\s,]+$/.test(user));
	check(Number.isInteger(historySeconds) && historySeconds >= 0 && historySeconds <= 600);
	check(Number.isInteger(imageSeconds) && imageSeconds > 0 && imageSeconds <= 60);
	const models = new Map(Object.entries(profiles).map(([name, args]) => {
		check(profileName.test(name));
		return [name, profile(args)];
	}));
	check((admin || models.size > 0) && models.size <= 20);
	function update(profiles) {
		const next = Object.entries(profiles).map(([name, args]) => [name,profile(args)]);
		clear();
		models.clear();
		for (const [name,value] of next) models.set(name,value);
	}
	const sessions = temporaryMap(6, historySeconds * 1000);
	const images = temporaryMap(4, imageSeconds * 1000);
	// One short-lived routing result for the private admin, never the text, IP, key or URL.
	const recent = temporaryMap(1, 300000);
	let generation = 0;
	function clear() {
		generation++;
		sessions.clear();
		images.clear();
		recent.clear();
	}
	async function ask(input, isPublic) {
		const { name, feature, session } = input;
		const cfg = models.get(name);
		check(cfg && ["chat","vision","compose"].includes(feature));
		check(typeof session === "string" && /^[\w-]{0,128}$/.test(session));
		const current = generation;
		const keep = historySeconds && input.history === true && feature === "chat";
		const key = name + ":" + (/^sess_[a-f0-9]{48}$/.test(session) ? session : "sess_" + id());
		let messages = cleanMessages(input.messages, cfg.vision && input.photos === true);
		check(messages.length === 1);
		if (keep && session) messages = [...(sessions.get(key) ?? []), ...messages];
		const draw = cfg.image && feature === "chat" && input.draw === true;
		const sessionId = key.slice(name.length + 1);
		const parts = messages.at(-1).parts;
		const managedChat = cfg.directDrawing && feature === "chat";
		const route = state => {
			if (managedChat && isPublic && generation === current) recent.put("phone", {state,draw:Boolean(draw),at:Date.now()});
		};
		const signal = AbortSignal.timeout(managedChat && draw ? 95000 : Math.min(cfg.timeout, 95) * 1000);
		async function drawOnce(prompt) {
			route("正在绘图");
			try {
				const output = await generateImage(prompt, {session:sessionId,text:"图片已生成"}, signal);
				route("图片已生成");
				return output;
			} catch {
				route("绘图请求失败");
				throw new Error("drawing failed");
			}
		}
		const intent = managedChat && drawingIntent(parts);
		if (intent && !draw) {
			route("手机未开启绘图");
			return {session:sessionId,text:drawingOff};
		}
		if (intent && intent.kind !== "draw") {
			route("绘图检查");
			return {session:sessionId,text:"手机绘图已开启，网关已配置绘图模型。本次未生成图片。"+drawingHelp};
		}
		if (intent) return drawOnce(intent.prompt);
		// Only a single all-text turn may be routed by GPT. Keep prior turns and photos out of prompts.
		const decide = managedChat && draw && messages.length===1 && parts.every(p=>p.type==="text");
		route(decide ? "GPT 判断中" : "普通文字对话");
		const useTools = draw && !cfg.directDrawing;
		const system = feature === "compose" ? composeSystem(cfg.composePrompt) : feature === "vision" ? cfg.visionPrompt : useTools ? cfg.system : decide ? cfg.drawingSystem : cfg.plainSystem;
		const request = buildRequest(cfg, system + "\n\n" + describeNow(), messages, {
			tools: useTools ? [IMAGE_TOOL] : undefined, serverTools: feature === "chat" ? cfg.serverTools : undefined,
		});
		if (cfg.provider === "openai") {
			const body = {...JSON.parse(request.body),store:false};
			if (decide) body.response_format=drawingFormat;
			request.body=JSON.stringify(body);
		}
		const reply = await upstream(transport, request, cfg, signal).catch(error=>{
			route("文字模型请求失败");
			throw error;
		});
		check(generation === current);
		if (decide) {
			const decision=readDecision(reply,parts);
			if (decision?.prompt) return drawOnce(decision.prompt);
			if (!decision) {
				route("未确认绘图意图");
				return {session:sessionId,text:"未能确认绘图请求，本次没有出图。"+drawingHelp};
			}
			reply.text=decision.answer;
			route("GPT 文字回答");
		}
		const result = { session: sessionId, text: reply.text.trim() };
		const tool = reply.toolCalls.find(item => item.name === IMAGE_TOOL.name);
		if (useTools && tool) await generateImage(tool.arguments?.prompt, result, signal);

		async function generateImage(prompt, output, timeout) {
			check(typeof prompt === "string" && prompt.length > 0 && prompt.length <= 8000);
			const image = cfg.directDrawing ? {...cfg.image,extra:{...cfg.image.extra,quality:"low",complexity:"low",n:1}} : cfg.image;
			const { b64 } = await upstream(transport, buildImageRequest(image, prompt), image, timeout, true);
			check(generation === current && typeof b64 === "string");
			const bytes = Buffer.from(b64, "base64");
			const {mime, ext, width, height} = inspectImage(bytes);
			output.image = { path: "/siri/image/" + id() + "." + ext, width, height, prompt };
			images.put(output.image.path, { mime, bytes, isPublic });
			output.text ||= "图片已生成";
			return output;
		}
		check(result.text && result.text.length <= 100_000);
		if (feature === "compose") Object.assign(result, splitCompose(result.text));
		if (reply.annotations) result.annotations = reply.annotations.filter(a => a.url_citation.url.startsWith("https://"));
		if (keep && !result.image && messages.every(m => m.parts.every(p => p.type === "text"))) {
			const history = [...messages, {role:"assistant", parts:[{type:"text",text:result.text}]}]
				.filter(m => m.parts.every(part => part.type === "text")).slice(-12);
			if (JSON.stringify(history).length <= 32_000) sessions.put(key, history);
			else sessions.put(key, []);
		}
		// Add the heading only to the displayed answer, after saving the unformatted turn.
		if (reply.model && feature !== "compose" && !result.image) {
			if (feature === "vision") result.summary = visionSummary(result.text);
			result.text = modelHeading(cfg.provider, reply.model) + "\n\n" + result.text;
		}
		return result;
	}
	let active = 0, count = 0, resetAt = 0;
	const server = createServer({requestTimeout: 12_000, headersTimeout: 8000}, async (req, res) => {
		const send = (status, obj) => {
			res.writeHead(status, {"Content-Type":"application/json; charset=utf-8"});
			res.end(JSON.stringify(obj));
		};
		res.setHeader("Cache-Control","no-store");
		res.setHeader("X-Content-Type-Options","nosniff");
		const isPublic = req.headers["x-siri-public"] === "1";
		if (admin && !isPublic && (req.url === "/" || req.url.startsWith("/admin/"))) {
			return admin.manage(req,res,read,update,recent.get("phone")).catch(() => send(500,{ok:false}));
		}
		// Images are 192-bit random URLs, valid for at most 60 seconds and only for this ingress.
		if (isPublic && admin && req.method === "GET" && req.url === "/setup") return admin.setup(res);
		if (isPublic && admin && req.method === "POST" && req.url === "/siri/pair") {
			if (req.headers.origin || req.headers["sec-fetch-site"] === "cross-site" || req.headers["x-siri-client"] !== "2"
				|| req.headers["content-type"] !== "application/json") return send(403,{ok:false});
			try {
				const result = admin.claim(JSON.parse(await read(req,256)).ticket,update);
				if (result) return send(200,result);
			} catch { /* Reject malformed and expired tickets alike. */ }
			return send(403,{ok:false});
		}
		const image = req.method === "GET" ? images.get(req.url) : null;
		const allowed = isPublic ? admin && (admin.authorized(req.headers.authorization) || (image?.isPublic && admin.active()))
			: req.headers["tailscale-user-login"] === user;
		if (!allowed || req.headers.origin || req.headers["sec-fetch-site"] === "cross-site") return send(403,{ok:false});
		if (Date.now() >= resetAt) { resetAt = Date.now() + 60_000; count = 0; }
		if (++count > 60 || active >= 4) return send(429,{ok:false});
		if (req.method === "GET") {
			if (!image || image.isPublic !== isPublic) return send(404,{ok:false});
			res.writeHead(200, {"Content-Type":image.mime});
			return res.end(image.bytes);
		}
		if (req.method !== "POST" || req.headers["x-siri-client"] !== "2" || req.headers["content-type"] !== "application/json") return send(400,{ok:false});
		active++;
		try {
			const input = JSON.parse(await read(req, 4_500_000));
			if (req.url === "/siri/clear") { clear(); return send(200,{ok:true}); }
			if (req.url === "/siri/status") return send(200,{ok:true, names:[...models.keys()],historySeconds,drawing:[...models].filter(([,cfg])=>cfg.image).map(([name])=>name)});
			if (req.url !== "/siri/ask") return send(404,{ok:false});
			if (!models.size) return send(503,{ok:false,code:"model_unconfigured"});
			const result = await ask(input,isPublic);
			const serialized = JSON.stringify(result);
			for (const cfg of models.values()) {
				for (const key of [cfg.key, cfg.image?.key]) if (key && key.length >= 8) check(!serialized.includes(key));
			}
			send(200,{ok:true,result});
		} catch {
			send(502,{ok:false});
		} finally { active--; }
	});
	server.once("close",clear);
	return server;
}
