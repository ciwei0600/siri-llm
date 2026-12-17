import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesToBase64 } from "../src/bytes.mjs";
import { MAX_IMAGE_BYTES, buildImageRequest, inspectImage, parseImageResponse } from "../src/image.mjs";
import { fakeJpeg, fakePng } from "./helpers.mjs";

const GOOGLE = "https://generativelanguage.googleapis.com";
const geminiCfg = (model = "gemini-nano-banana-3", baseURL = `${GOOGLE}/v1beta/openai`) => ({ ok: true, provider: "gemini", label: "Gemini", baseURL, key: "AIza-1", model, extra: {} });
const geminiReply = (parts, finishReason = "STOP") => JSON.stringify({ candidates: [{ content: { role: "model", parts }, finishReason }] });
const inline = (data, mimeType = "image/jpeg") => ({ inlineData: { mimeType, data } });

test("buildImageRequest：地址、认证头、请求体（附带各家要求的额外参数）；没有密钥时不发认证头", () => {
	const req = buildImageRequest({ baseURL: "https://api.openai.com/v1/", key: "sk-1", model: "gpt-image-1", extra: { output_format: "jpeg" } }, "a baby penguin");
	assert.equal(req.url, "https://api.openai.com/v1/images/generations");
	assert.equal(req.headers.Authorization, "Bearer sk-1");
	assert.deepEqual(JSON.parse(req.body), { model: "gpt-image-1", prompt: "a baby penguin", output_format: "jpeg" });
	assert.ok(!("Authorization" in buildImageRequest({ baseURL: "https://a.com/v1", key: "", model: "m", extra: {} }, "p").headers));
});

test("buildImageRequest：Google 的地址走 Gemini 原生的 :generateContent，密钥放 x-goog-api-key，只要图片", () => {
	const req = buildImageRequest(geminiCfg(), "a baby penguin");
	assert.equal(req.url, `${GOOGLE}/v1beta/models/gemini-nano-banana-3:generateContent`);
	assert.equal(req.headers["x-goog-api-key"], "AIza-1");
	assert.ok(!("Authorization" in req.headers));
	assert.deepEqual(JSON.parse(req.body), { contents: [{ role: "user", parts: [{ text: "a baby penguin" }] }], generationConfig: { responseModalities: ["IMAGE"] } });

	// 官方 OpenAI 兼容地址、只写域名、模型名带 models/ 前缀，都落到同一个原生地址
	for (const baseURL of [`${GOOGLE}/v1beta/openai/`, GOOGLE, `${GOOGLE}/v1/`]) {
		assert.equal(buildImageRequest(geminiCfg("models/gemini-3-pro-image", baseURL), "p").url, `${GOOGLE}/v1beta/models/gemini-3-pro-image:generateContent`);
	}
	// 没有密钥不带密钥头；自定义请求头照样带上，也能盖掉默认的
	assert.ok(!("x-goog-api-key" in buildImageRequest({ ...geminiCfg(), key: "" }, "p").headers));
	const custom = buildImageRequest({ ...geminiCfg(), userAgent: "UA/1", headers: { "X-Trace": "1", "x-goog-api-key": "other" } }, "p").headers;
	assert.deepEqual([custom["User-Agent"], custom["X-Trace"], custom["x-goog-api-key"]], ["UA/1", "1", "other"]);
});

test("buildImageRequest：只认 https 的 Google 官方域名；相似的域名、普通中转仍走 /images/generations，密钥不会发给别人", () => {
	for (const baseURL of ["https://generativelanguage.googleapis.com.evil.test/v1", "https://evil.test/generativelanguage.googleapis.com/v1", "http://generativelanguage.googleapis.com/v1", "https://api.openai.com/v1"]) {
		const req = buildImageRequest(geminiCfg("gemini-nano-banana-3", baseURL), "p");
		assert.equal(req.url, `${baseURL}/images/generations`, baseURL);
		assert.ok(!("x-goog-api-key" in req.headers));
		assert.equal(JSON.parse(req.body).prompt, "p");
	}
});

test("parseImageResponse：Gemini 原生返回取第一张正式的图，跳过 thought 草图，兼容 inline_data", () => {
	assert.deepEqual(parseImageResponse(200, geminiReply([{ text: "好的" }, inline("QUJD")])), { b64: "QUJD" });
	assert.deepEqual(parseImageResponse(200, geminiReply([{ thought: true, ...inline("REVG", "image/png") }, inline("QUJD"), inline("R0hJ")])), { b64: "QUJD" });
	assert.deepEqual(parseImageResponse(200, geminiReply([{ inline_data: { mime_type: "image/png", data: "QUJD" } }])), { b64: "QUJD" });
});

test("parseImageResponse：Gemini 没出图时说清原因（被拦截、结束原因、只回了文字）；错误状态码照常带上原文", () => {
	assert.throws(() => parseImageResponse(200, JSON.stringify({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" }, usageMetadata: { promptTokenCount: 9 } })), /上游拦截了这个描述（PROHIBITED_CONTENT），换个说法再试。/, "提示词被拦时 Google 不返回 candidates");
	assert.throws(() => parseImageResponse(200, JSON.stringify({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] })), /上游拦截了这个描述（SAFETY）/);
	assert.throws(() => parseImageResponse(200, geminiReply([], "IMAGE_SAFETY")), /上游没有出图（IMAGE_SAFETY）。/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ text: "抱歉，\n这个我画不了" }], "NO_IMAGE")), /上游没有出图（NO_IMAGE）：抱歉， 这个我画不了/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ text: "我来描述一下这张图" }])), /上游只回了文字，没有出图：我来描述一下这张图/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ thought: true, text: "草稿" }])), /上游没有返回图片。/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ candidates: [] })), /上游没有返回图片。/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ text: "长".repeat(500) }])), error => error.message.length < 160);
	const notFound = { error: { code: 404, message: "models/gemini-nano-banana-3 is not found for API version v1beta, or is not supported for predict.", status: "NOT_FOUND" } };
	assert.throws(() => parseImageResponse(404, JSON.stringify(notFound)), /上游返回 404：models\/gemini-nano-banana-3 is not found/);
});

test("parseImageResponse：各种出错情形都给出中文原因", () => {
	assert.throws(() => parseImageResponse(401, JSON.stringify({ error: { message: "invalid key" } })), /上游返回 401：invalid key/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ error: { message: "内容被拦截" } })), /上游报错：内容被拦截/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ data: [] })), /上游没有返回图片/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ data: [{ b64_json: "" }] })), /上游没有返回图片/);
	assert.throws(() => parseImageResponse(200, "<html>"), /上游返回的不是 JSON/);
	assert.throws(() => parseImageResponse(200, "", "application/octet-stream"), /上游返回 200，但内容是空的（Content-Type: application\/octet-stream）/);
	assert.throws(() => parseImageResponse(204, ""), /上游返回 204，但内容是空的。/);
});

test("inspectImage：给出格式和尺寸；太大、认不出格式时抛出和发布图片时一样的说明，而且不存任何东西", () => {

	assert.deepEqual(inspectImage(fakePng(640, 480)), { mime: "image/png", ext: "png", width: 640, height: 480, known: true });
	assert.deepEqual(inspectImage(fakeJpeg(800, 600)), { mime: "image/jpeg", ext: "jpg", width: 800, height: 600, known: true });
	assert.throws(() => inspectImage(fakePng(8, 8, MAX_IMAGE_BYTES)), /图片太大（9\.1 MB），超过了网关允许的 9\.0 MB/);
	assert.throws(() => inspectImage(Uint8Array.from([1, 2, 3])), /图片格式不支持/);
});
