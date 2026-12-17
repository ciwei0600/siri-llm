import { SIRI_ROUTE } from "./constants.mjs";
import { current, finish, gateway, PANEL } from "./mobile.mjs";
import { identifyFeature } from "./features.mjs";
import { headerOf } from "./headers.mjs";
import { detectRequest, parseSiriRequest, buildSiriBody, buildComposeBody, buildSiriImageBody, deriveSummary, SIRI_VISION_MODEL_ID } from "./siri.mjs";
import { visionSummary } from "./vision.mjs";

const send = body => finish(200, body, "text/event-stream");
const stop = text => send(buildSiriBody({ text, summary:"本地提示", continueUrl:PANEL + "/" }));

async function handle() {
	const cfg = current();
	if (!cfg) return stop("请先在小火箭的 Siri 面板设置网关。");
	const match = SIRI_ROUTE.exec($request.url);
	if (!match || $request.method !== "POST") throw new Error();
	const body = typeof $request.body === "string" ? JSON.parse($request.body) : $request.body;
	const { mode, contentKey } = detectRequest(body);
	const byAgent = identifyFeature(headerOf($request.headers, "user-agent"), body);
	const feature = mode === "compose" ? "compose" : byAgent;
	const groupFeature = identifyFeature("",body);
	if (!cfg[feature] || !cfg[byAgent] || (groupFeature !== "chat" && !cfg[groupFeature])) return stop("此功能已关闭，请求已在本地停止。");
	const parsed = parseSiriRequest(body, { clean: feature === "chat" });
	// Only the gateway may recall text history, scoped by profile and session.
	const messages = parsed.slice(-1);
	if (!messages.length || messages.at(-1).role !== "user") throw new Error();
	if (!cfg.vision && messages.some(m => m.parts.some(p => p.type === "image"))) return stop("图片发送已关闭。");
	const {result} = await gateway(cfg, "ask", { name:cfg.name, feature, session:match[1] || "", messages,
		history:cfg.history, draw:cfg.draw, photos:cfg.vision });
	if (!/^sess_[a-f0-9]{48}$/.test(result.session) || typeof result.text !== "string" || !result.text) throw new Error();
	const base = { continueUrl:PANEL + "/", session:{ id:result.session, resumed:!!match[1] } };
	if (feature === "compose") return send(buildComposeBody({ ...base, text:result.body, refinements:result.refinements, contentKey }));
	const summary = feature === "vision" ? result.summary ?? visionSummary(result.text) : deriveSummary(messages);
	if (result.image) {
		const {path, width, height, prompt} = result.image;
		if (!cfg.draw || !/^\/siri\/image\/[a-f0-9]{48}\.(png|jpg|webp)$/.test(path)) throw new Error();
		return send(buildSiriImageBody({ ...base, summary, width, height, prompt, url:cfg.origin + path, caption:result.text }));
	}
	return send(buildSiriBody({ ...base, summary, text:result.text, annotations:result.annotations,
		...(feature === "vision" && {model:SIRI_VISION_MODEL_ID}) }));
}

handle().catch(() => stop("请求已在本地停止。请检查网关、权限及模型配置。"));
