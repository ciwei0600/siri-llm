import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveConfig } from "../src/config.mjs";
import { IMAGE_TOOL } from "../src/image.mjs";
import { MAX_CITATIONS, UpstreamError, buildRequest, endpoint, extractAnnotations, notJsonError, parseResponse, toolsRejected } from "../src/llm.mjs";

import { DEEPSEEK_WEB_TOOLS } from "../src/providers.mjs";
const text = t => ({ role: "user", parts: [{ type: "text", text: t }] });
const image = { type: "image", mime: "image/jpeg", data: "QUJD" };
const relay = extra => resolveConfig({ Provider: "relay", RelayModel: "m-1", RelayKey: "k-1", ...extra });

test("endpoint：补路径、去重复斜杠、已经是完整接口就原样用", () => {
	assert.equal(endpoint("https://a.com/v1", "/chat/completions"), "https://a.com/v1/chat/completions");
	assert.equal(endpoint("https://a.com/v1/", "/chat/completions"), "https://a.com/v1/chat/completions");
	assert.equal(endpoint("https://a.com/v1/chat/completions", "/chat/completions"), "https://a.com/v1/chat/completions");
	assert.equal(endpoint("https://a.com/v1/messages/", "/messages"), "https://a.com/v1/messages");
});

test("buildRequest（OpenAI 格式）：地址、请求头、没有图片时用字符串、不带 max_tokens 和 tools", () => {
	const cfg = resolveConfig({ GrokKey: "xai-1", GrokModel: "grok-x" });
	const req = buildRequest(cfg, "系统", [text("你好"), { role: "assistant", parts: [{ type: "text", text: "嗨" }] }]);
	assert.equal(req.url, "https://api.x.ai/v1/chat/completions");
	assert.equal(req.headers.Authorization, "Bearer xai-1");
	assert.equal(req.headers["Content-Type"], "application/json");
	assert.deepEqual(JSON.parse(req.body), {
		model: "grok-x",
		stream: false,
		messages: [
			{ role: "system", content: "系统" },
			{ role: "user", content: "你好" },
			{ role: "assistant", content: "嗨" },
		],
	});
});

test("buildRequest（OpenAI 格式）：有图片时用 content 数组；max tokens 的字段名因服务商而异", () => {
	const grok = resolveConfig({ GrokKey: "k", MaxTokens: "300" });
	const gpt = resolveConfig({ Provider: "openai", OpenAIKey: "k", MaxTokens: "300" });
	const deepseek = resolveConfig({ Provider: "deepseek", DeepSeekKey: "k", MaxTokens: "300" });
	const messages = [{ role: "user", parts: [image, { type: "text", text: "这是什么" }] }];
	const bodyOf = cfg => JSON.parse(buildRequest(cfg, "s", messages).body);
	assert.deepEqual(bodyOf(grok).messages[1].content, [
		{ type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } },
		{ type: "text", text: "这是什么" },
	]);
	assert.equal(bodyOf(deepseek).max_tokens, 300);
	for (const cfg of [grok, gpt]) {
		assert.equal(bodyOf(cfg).max_completion_tokens, 300, cfg.provider);
		assert.ok(!("max_tokens" in bodyOf(cfg)), cfg.provider);
	}
});

test("buildRequest：中转可以不带密钥（不发 Authorization）", () => {
	assert.ok(!("Authorization" in buildRequest(relay({ RelayURL: "https://a.com/v1", RelayKey: "" }), "s", [text("x")]).headers));
});

test("buildRequest（Claude 格式）：x-api-key、版本头、默认 max_tokens、图片 block；官方接口不带 Authorization", () => {
	const cfg = resolveConfig({ Provider: "claude", ClaudeKey: "sk-ant-1" });
	const req = buildRequest(cfg, "系统", [{ role: "user", parts: [image, { type: "text", text: "这是什么" }] }]);
	assert.equal(req.url, "https://api.anthropic.com/v1/messages");
	assert.equal(req.headers["x-api-key"], "sk-ant-1");
	assert.equal(req.headers["anthropic-version"], "2023-06-01");
	assert.ok(!("Authorization" in req.headers));
	assert.deepEqual(JSON.parse(req.body), {
		model: "claude-sonnet-5-5",
		max_tokens: 16000,
		system: "系统",
		messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } }, { type: "text", text: "这是什么" }] }],
	});
	assert.equal(JSON.parse(buildRequest(resolveConfig({ Provider: "claude", ClaudeKey: "k", MaxTokens: "999" }), "s", [text("x")]).body).max_tokens, 999);
});

test("buildRequest：Claude 格式的中转两种认证头都带", () => {
	const req = buildRequest(relay({ RelayURL: "https://a.com", RelayFormat: "anthropic" }), "s", [text("x")]);
	assert.equal(req.url, "https://a.com/v1/messages");
	assert.equal(req.headers["x-api-key"], "k-1");
	assert.equal(req.headers.Authorization, "Bearer k-1");
});

test("buildRequest：工具按各家的格式带上（OpenAI 的 function，Claude 的 input_schema）", () => {
	const openai = JSON.parse(buildRequest(resolveConfig({ GrokKey: "k" }), "s", [text("画只猫")], { tools: [IMAGE_TOOL] }).body);
	assert.deepEqual(openai.tools, [{ type: "function", function: { name: "generate_image", description: IMAGE_TOOL.description, parameters: IMAGE_TOOL.parameters } }]);
	const claude = JSON.parse(buildRequest(resolveConfig({ Provider: "claude", ClaudeKey: "k" }), "s", [text("画只猫")], { tools: [IMAGE_TOOL] }).body);
	assert.deepEqual(claude.tools, [{ name: "generate_image", description: IMAGE_TOOL.description, input_schema: IMAGE_TOOL.parameters }]);
	assert.ok(!("tools" in JSON.parse(buildRequest(resolveConfig({ GrokKey: "k" }), "s", [text("x")], { tools: [] }).body)), "空的工具列表不发");
});

test("parseResponse：OpenAI 的各种返回形态", () => {
	const ok = content => parseResponse(200, JSON.stringify({ choices: [{ message: { role: "assistant", content } }] }));
	assert.deepEqual(ok("你好"), { text: "你好", toolCalls: [] });
	assert.equal(ok([{ type: "text", text: "你" }, { type: "text", text: "好" }]).text, "你好");
	assert.equal(ok(null).text, "");
	assert.equal(parseResponse(200, JSON.stringify({ choices: [{ message: { content: null, refusal: "不能回答" } }] })).text, "不能回答");
	assert.equal(parseResponse(200, JSON.stringify({ choices: [] })).text, "");
});

test("parseResponse：OpenAI 的工具调用（参数是 JSON 字符串；参数坏了就当空对象）", () => {
	const call = args => ({ choices: [{ finish_reason: "tool_calls", message: { content: "我来画", tool_calls: [{ id: "c1", type: "function", function: { name: "generate_image", arguments: args } }] } }] });
	const reply1 = parseResponse(200, JSON.stringify(call(JSON.stringify({ prompt: "a penguin", caption: "小企鹅" }))));
	assert.equal(reply1.text, "我来画");
	assert.deepEqual(reply1.toolCalls, [{ name: "generate_image", arguments: { prompt: "a penguin", caption: "小企鹅" } }]);
	assert.deepEqual(parseResponse(200, JSON.stringify(call("{坏的"))).toolCalls, [{ name: "generate_image", arguments: {} }]);
});

test("parseResponse：Claude 只取 text block，忽略思考；tool_use 变成工具调用", () => {
	const body = JSON.stringify({
		type: "message",
		content: [
			{ type: "thinking", thinking: "嗯" },
			{ type: "text", text: "你好" },
			{ type: "text", text: "！" },
			{ type: "tool_use", id: "t1", name: "generate_image", input: { prompt: "a cat", caption: "猫" } },
		],
	});
	assert.deepEqual(parseResponse(200, body), { text: "你好！", toolCalls: [{ name: "generate_image", arguments: { prompt: "a cat", caption: "猫" } }] });
});

test("parseResponse：错误会变成可读的中文信息，并带上状态码", () => {
	assert.throws(() => parseResponse(401, JSON.stringify({ error: { message: "Incorrect API key" } })), /上游返回 401：Incorrect API key/);
	assert.throws(() => parseResponse(429, JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "慢一点" } })), /上游返回 429：慢一点/);
	assert.throws(() => parseResponse(502, "<html><body>Bad  Gateway</body></html>"), /上游返回 502：<html><body>Bad Gateway<\/body><\/html>/);
	assert.throws(() => parseResponse(500, ""), /上游返回 500：（没有内容）/);
	assert.throws(() => parseResponse(200, JSON.stringify({ error: { message: "额度不足" } })), /上游报错：额度不足/);
	assert.throws(() => parseResponse(200, "<html>登录</html>"), /上游返回的不是 JSON/);
	assert.throws(() => parseResponse(200, JSON.stringify({ type: "error", error: { message: "过载" } })), /上游报错：过载/);
	try {
		parseResponse(401, "{}");
		assert.fail("应该抛错");
	} catch (error) {
		assert.ok(error instanceof UpstreamError);
		assert.equal(error.status, 401);
	}
});

test("notJsonError：有内容时给原文；内容是空的（200 / 204 / 只有空白）时说明状态码，有 Content-Type 就带上", () => {
	assert.equal(notJsonError(200, "<html>登录</html>", "text/html").message, "上游返回的不是 JSON：<html>登录</html>");
	assert.equal(notJsonError(200, "", "application/octet-stream").message, "上游返回 200，但内容是空的（Content-Type: application/octet-stream）。可能是这个入口没开放这个接口，或被它前面的防护拦了。");
	assert.equal(notJsonError(204, " \n ").message, "上游返回 204，但内容是空的。可能是这个入口没开放这个接口，或被它前面的防护拦了。");
	assert.ok(notJsonError(200, "") instanceof UpstreamError);
	assert.throws(() => parseResponse(200, "", "text/plain"), /上游返回 200，但内容是空的（Content-Type: text\/plain）/);
	assert.throws(() => parseResponse(204, ""), /上游返回 204，但内容是空的。/);
	assert.throws(() => parseResponse(500, "", "text/plain"), /上游返回 500：（没有内容）/, "非 2xx 的空内容还是老说法");
});

test("toolsRejected：只有 400/404/422 并且提到工具 / 函数 / 联网搜索时才算「不支持工具」", () => {
	const err = (status, message) => new UpstreamError(message, status);
	assert.equal(toolsRejected(err(400, "上游返回 400：Unsupported parameter: tools")), true);
	assert.equal(toolsRejected(err(422, "上游返回 422：function calling is not supported")), true);
	assert.equal(toolsRejected(err(400, "上游返回 400：该模型不支持工具调用")), true);
	assert.equal(toolsRejected(err(400, "上游返回 400：Web search is not enabled for this organization.")), true, "Claude 的管理员关了联网搜索，文档里写的就是 400 说 web search is not enabled");
	assert.equal(toolsRejected(err(401, "上游返回 401：web search is not enabled")), false);
	assert.equal(toolsRejected(err(400, "上游返回 400：model not found")), false);
	assert.equal(toolsRejected(err(401, "上游返回 401：invalid tool key")), false);
	assert.equal(toolsRejected(new Error("tool")), false);
});

test("parseResponse：个别中转无视 stream:false 仍返回 SSE，也能拼出完整回答", () => {
	const openai = ['data: {"choices":[{"delta":{"role":"assistant"}}]}', 'data: {"choices":[{"delta":{"content":"你"}}]}', 'data: {"choices":[{"delta":{"content":"好"}}]}', "data: [DONE]", ""].join("\n\n");
	assert.equal(parseResponse(200, openai).text, "你好");
	const claude = [
		'event: message_start\ndata: {"type":"message_start"}',
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"你"}}',
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"好"}}',
		'event: message_stop\ndata: {"type":"message_stop"}',
		"",
	].join("\r\n\r\n");
	assert.equal(parseResponse(200, claude).text, "你好");
	assert.throws(() => parseResponse(200, 'data: {"error":{"message":"中途出错"}}\n\n'), /上游报错：中途出错/);
});

test("buildRequest：serverTools 原样接在客户端工具后面，三种接口格式都一样；一个工具都没有就不写 tools", () => {
	const ds = resolveConfig({ Provider: "deepseek", DeepSeekKey: "sk-ds", WebSearch: "1" });
	const body = (cfg, options) => JSON.parse(buildRequest(cfg, "s", [text("搜索 DeepSeek")], options).body);

	assert.deepEqual(body(ds, { serverTools: ds.serverTools }).tools, DEEPSEEK_WEB_TOOLS);
	assert.deepEqual(body(ds, { serverTools: ds.serverTools }).thinking, { type: "disabled" }, "联网搜索要在关思考的情况下用");
	const draw = { type: "function", function: { name: "generate_image", description: IMAGE_TOOL.description, parameters: IMAGE_TOOL.parameters } };
	assert.deepEqual(body(ds, { tools: [IMAGE_TOOL], serverTools: ds.serverTools }).tools, [draw, ...DEEPSEEK_WEB_TOOLS]);

	const web = [{ type: "web_search" }];
	const url = { RelayURL: "https://example.com/v1" };
	assert.deepEqual(body({ ...relay(url), format: "responses" }, { tools: [IMAGE_TOOL], serverTools: web }).tools, [{ type: "function", name: "generate_image", description: IMAGE_TOOL.description, parameters: IMAGE_TOOL.parameters }, ...web]);
	assert.deepEqual(body(relay({ ...url, RelayFormat: "anthropic" }), { tools: [IMAGE_TOOL], serverTools: web }).tools, [{ name: "generate_image", description: IMAGE_TOOL.description, input_schema: IMAGE_TOOL.parameters }, ...web]);

	for (const options of [undefined, {}, { tools: [], serverTools: [] }]) assert.equal("tools" in body(ds, options), false, JSON.stringify(options));
});

test("extractAnnotations / parseResponse：各家格式的网址引用统一成 url_citation，按网址去重、只收 http(s)、最多 MAX_CITATIONS 条；没有引用就没有 annotations", () => {
	const chat = JSON.stringify({
		choices: [
			{
				message: {
					role: "assistant",
					reasoning_content: "思考内容不会出现在结果里",
					content: "DeepSeek V4.1 支持原生搜索。",
					annotations: [
						{ type: "url_citation", url_citation: { url: "https://api-docs.deepseek.com/a", title: "  DeepSeek \n 文档  ", start_index: 0, end_index: 10 } },
						{ type: "url_citation", url_citation: { url: "https://api-docs.deepseek.com/a", title: "重复的网址去掉" } },
						{ type: "url_citation", url_citation: { url: "https://api-docs.deepseek.com/b", title: "" } },
						{ type: "url_citation", url_citation: { url: "ftp://invalid.test/x", title: "不是 http" } },
					],
					server_tool_calls: [{ index: 0, calls: [{ index: 0, type: "deepseek_web_search", status: "completed" }] }],
				},
			},
		],
	});
	// DeepSeek 的响应前面可能有保活用的空行
	assert.deepEqual(parseResponse(200, `\n\n${chat}`), {
		text: "DeepSeek V4.1 支持原生搜索。",
		toolCalls: [],
		annotations: [
			{ type: "url_citation", url_citation: { index: 0, title: "DeepSeek 文档", url: "https://api-docs.deepseek.com/a" } },
			{ type: "url_citation", url_citation: { index: 1, title: "https://api-docs.deepseek.com/b", url: "https://api-docs.deepseek.com/b" } },
		],
	});

	const responses = parseResponse(200, JSON.stringify({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "参考", annotations: [{ type: "url_citation", url: "https://openai.com/news", title: "OpenAI News" }] }] }] }));
	assert.deepEqual(responses.annotations, [{ type: "url_citation", url_citation: { index: 0, title: "OpenAI News", url: "https://openai.com/news" } }]);

	// Anthropic 的 content[].citations、web_search_tool_result 和顶层的网址字符串数组（同一个网址只算一条）
	const anthropic = parseResponse(
		200,
		JSON.stringify({
			type: "message",
			content: [
				{ type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://jma.go.jp/weather", title: "日本气象厅" }] },
				{ type: "text", text: "来自 Claude", citations: [{ type: "web_search_result_location", url: "https://anthropic.com/a", title: "Anthropic" }] },
			],
			citations: ["https://perplexity.ai/x", "https://anthropic.com/a"],
		}),
	);
	assert.deepEqual(anthropic.annotations, [
		{ type: "url_citation", url_citation: { index: 0, title: "日本气象厅", url: "https://jma.go.jp/weather" } },
		{ type: "url_citation", url_citation: { index: 1, title: "Anthropic", url: "https://anthropic.com/a" } },
		{ type: "url_citation", url_citation: { index: 2, title: "https://perplexity.ai/x", url: "https://perplexity.ai/x" } },
	]);

	assert.equal(extractAnnotations({ citations: Array.from({ length: MAX_CITATIONS + 5 }, (_, i) => `https://example.com/${i}`) }).length, MAX_CITATIONS);

	// 中转无视 stream:false 返回 SSE 时，各分片里的引用合在一起
	const sse = [
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"答"}}',
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"citations_delta","citation":{"url":"https://docs.test/1","title":"引用1"}}}',
		"data: [DONE]",
		"",
	].join("\n\n");
	assert.deepEqual(parseResponse(200, sse), { text: "答", toolCalls: [], annotations: [{ type: "url_citation", url_citation: { index: 0, title: "引用1", url: "https://docs.test/1" } }] });

	assert.deepEqual(parseResponse(200, JSON.stringify({ choices: [{ message: { content: "没有引用" } }] })), { text: "没有引用", toolCalls: [] });
	assert.throws(() => parseResponse(200, `\n${JSON.stringify({ error: { message: "midstream failed" } })}`), /上游报错：midstream failed/);
});

test("模型名只取响应元数据，忽略缺失、异常或互相矛盾的值", () => {
	const chat = model => ({ model, choices:[{delta:{content:"OK"}}] });
	const stream = (...events) => parseResponse(200, events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join(""));
	for (const model of [undefined, "", 123, "x\ny", "sk-test", "sr_test", "https://test", "x".repeat(101)]) {
		assert.deepEqual(parseResponse(200, JSON.stringify(chat(model))), {text:"OK",toolCalls:[]});
	}
	assert.equal(stream(chat("gpt-6.3-astra"),chat(undefined)).model,"gpt-6.3-astra");
	assert.equal(stream(chat("a"),chat("b"),chat("a")).model,undefined);
	assert.equal(stream(chat("a"),chat("<html>")).model,undefined);
	assert.equal(stream({type:"response.output_text.delta",delta:"OK"},{type:"response.completed",response:{model:"gpt-5"}}).model,"gpt-5");
	assert.equal(stream({type:"message_start",message:{model:"claude-test"}}).model,"claude-test");
});
