import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { defaultSystemPrompt, resolveConfig } from "../src/config.mjs";
import { buildRequest, parseResponse } from "../src/llm.mjs";
import { buildImageRequest, IMAGE_TOOL, inspectImage, parseImageResponse } from "../src/image.mjs";
import { composeSystem, splitCompose } from "../src/compose.mjs";
import { visionSummary } from "../src/vision.mjs";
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

// Managed OpenAI chat cannot combine Astra reasoning with function tools.
// Only a direct command in this turn can spend image credits. Never use history or a photo.
function drawingCommand(parts) {
	if (parts.length !== 1 || parts[0].type !== "text") return false;
	const text = parts[0].text.trim();
	if (!text || text.length > 8000 || /[?？]|提示词|提示语|文案|写一段|视频|怎么|如何|不要画|多少钱|收费|教程|代码|步骤|需要多久|[吗呢][。！! ]*$|能不能/.test(text)) return false;
	const command = text.replace(/^(?:请|麻烦)?你?(?:帮我|给我|替我|帮忙)?\s*/, "");
	return /^(?:画(?:一?[张幅个只朵匹棵座条头辆艘颗对]|图[，,:： ])|绘制一?[张幅])\s*[^，。！! ]/.test(command)
		|| /^生成(?:一?[张幅].{0,120}(?:图|画|照片|头像|壁纸)|图片|图像|插画|照片|头像|壁纸)/.test(command)
		|| /^(?:draw (?:a |an )|generate an image of )\S/i.test(command);
}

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
	let generation = 0;
	function clear() {
		generation++;
		sessions.clear();
		images.clear();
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
		if (cfg.directDrawing && feature === "chat" && drawingCommand(parts)) {
			if (!draw) return { session:sessionId, text:"请在小火箭的 Siri 本机设置页勾选「允许绘图」，点「验证并保存」后再试。" };
			return generateImage(parts[0].text.trim(), {session:sessionId,text:"图片已生成"}, AbortSignal.timeout(95000));
		}
		const useTools = draw && !cfg.directDrawing;
		const system = feature === "compose" ? composeSystem(cfg.composePrompt) : feature === "vision" ? cfg.visionPrompt : useTools ? cfg.system : cfg.plainSystem;
		const request = buildRequest(cfg, system + "\n\n" + describeNow(), messages, {
			tools: useTools ? [IMAGE_TOOL] : undefined, serverTools: feature === "chat" ? cfg.serverTools : undefined,
		});
		const signal = AbortSignal.timeout(Math.min(cfg.timeout, 95) * 1000);
		if (cfg.provider === "openai") request.body = JSON.stringify({...JSON.parse(request.body),store:false});
		const reply = await upstream(transport, request, cfg, signal);
		check(generation === current);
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
			return admin.manage(req,res,read,update).catch(() => send(500,{ok:false}));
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
