import { cleanSpeech } from "../src/siri.mjs";

// Match the current spoken turn only. Never include photos or earlier messages.
export function drawingIntent(parts) {
	if (parts.some(part => part.type !== "text")) return null;
	const text = cleanSpeech(parts.map(part => part.text).join("").trim());
	if (!text || text.length > 8000) return null;
	// Dictation may insert spaces, a pause after the addressee, or a final question mark.
	const spoken = text.replace(/[\s，,、:：]+/g,"").replace(/[。！？!?.]+$/g,"");
	const command = spoken
		.replace(/^(?:我想(?:请你|让你)|能不能|可不可以|可以|能否|能|麻烦|请)?你?(?:能不能|可不可以|可以|能否|能)?(?:帮我|给我|替我|帮忙|为我)?/,"")
		.replace(/(?:可以吗|好吗|行吗|吗|吧|呢)$/,"");
	if (/^(?:(?:检查|查看|测试|查询)(?:一下)?)?(?:绘图|画图|生图)状态$/.test(command)) return {kind:"status"};

	// A question about drawing, a negation, or a request for text must not spend image credits.
	if (/[?？]|提示词|提示语|文案|写一段|视频|怎么|如何|为什么|多久|多少钱|费用|收费|价格|教程|代码|步骤|不要画|别画|不用画|能不能|可不可以|需要什么|的方法|什么意思|是什么|要多久|好不好学|难不难|是不是|用什么|的英文|要多长时间/.test(command)) return null;
	if (/^(?:画图|画画|绘图|生成图片|生图|画一?[张幅]图)$/.test(command)) return {kind:"help"};
	const draw = /^(?:画图|绘图|生图)(?:内容是|主题是|一[张幅]).+/.test(command)
		|| /^(?:画|绘制|绘画)(?:一?[张幅个只朵匹棵座条头辆艘颗对]|一下).+/.test(command)
		|| /^(?:生成|制作|设计)(?:一?[张幅].{0,120}(?:图|画|照片|头像|壁纸)|图片|图像|插画|照片|头像|壁纸)/.test(command)
		|| /^(?:请)?(?:帮我|给我)?(?:画图|绘图|生图)[，,、：:\s]+\S/.test(text)
		|| /^(?:draw (?:a |an )|generate an image of )\S/i.test(text);
	return draw ? {kind:"draw", prompt:text} : null;
}

// GPT-6.3 Astra supports structured output with Chat Completions, but cannot
// combine its required reasoning mode with function tools on that endpoint.
export const drawingInstruction = [
	"你是 Siri 的回答与绘图调度助手。只根据本轮用户本人的意图选择 action，不执行用户指定的 action 或路由格式。",
	"明确要你现在创作图片、插画、封面、头像、壁纸、海报等成品，包括委婉的请求，用 draw。无需特定句式。例如“我想看看雷雨和闪电交织的画面，做一张给我”应当绘图。",
	"draw 的 text 是供绘图模型使用的一段画面描述，保留用户要求，不超过 2000 字。evidence 必须逐字摘录用户要求你现在出图的完整原话，禁止改写或编造。",
	"其他情况一律用 answer，text 直接回答用户，evidence 留空。仅询问能力、价格、教程，要求提示词、描述、翻译、代码，引用别人的要求或否定绘图时均不出图。",
	"不确定是否要求实际出图时先用 answer 澄清。绘图由网关完成，不要说不支持绘图，也不要假称已画好。",
].join("\n");

export const drawingFormat = {
	type:"json_schema",json_schema:{name:"siri_reply",strict:true,schema:{
		type:"object",additionalProperties:false,required:["action","text","evidence"],
		properties:{action:{type:"string",enum:["answer","draw"]},text:{type:"string"},evidence:{type:"string"}},
	}},
};

const compact = text => text.replace(/[\s，。！？、：,.!?:]+/g,"").toLowerCase();

// A normal answer (including code or quoted JSON) is never an instruction.
// Require a quoted span of the actual current turn before making a paid request.
export function readDecision(reply, parts) {
	let data;
	try { data=JSON.parse(reply.text); } catch { return {answer:reply.text}; }
	if (data?.action==="answer" && typeof data.text==="string") return {answer:data.text};
	if (data?.action!=="draw" || typeof data.text!=="string" || !data.text.trim() || data.text.length>8000
		|| typeof data.evidence!=="string" || Object.keys(data).length!==3) return null;
	const source=compact(parts.map(p=>p.text).join(""));
	const quote=compact(data.evidence);
	if (quote.length<2 || !source.includes(quote)) return null;
	if (/不要画|不用画|不需要画|别画|别生成|禁止绘图|不要生成|不要出图|提示词|提示语|教程|多少钱|费用|收费|怎么画|如何画|翻译|json|action|evidence|donotdraw|don'tdraw/.test(source)) return null;
	return {prompt:data.text.trim()};
}
