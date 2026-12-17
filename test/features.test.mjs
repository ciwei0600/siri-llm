import { identifyFeature } from "../src/features.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { headerOf } from "../src/headers.mjs";

/** 三种功能真实的 User-Agent（来自抓包） */
const SIRI = "Siri (iPhone - Version 27.3.0)";
const WRITING = "WritingTools (iPhone - Version 27.3.0)";
const VISION = "VisualIntelligence (iPhone - Version 27.3.0)";

const withGroup = id => ({ configuration: { response_configuration_group_id: id } });

test("identifyFeature：按 User-Agent 的开头认，版本号不管", () => {
	assert.equal(identifyFeature(SIRI), "chat");
	assert.equal(identifyFeature(WRITING), "compose");
	assert.equal(identifyFeature(VISION), "vision");
	assert.equal(identifyFeature("Siri (iPhone - Version 27.4.1)"), "chat");
	assert.equal(identifyFeature("WritingTools (iPad - Version 28.0.0)"), "compose");
	assert.equal(identifyFeature("visualintelligence"), "vision", "不分大小写");
	assert.equal(identifyFeature("writingtools (iphone)"), "compose", "写作工具也不分大小写");
	assert.equal(identifyFeature(`  ${WRITING}  `), "compose", "前后的空白不管");
});

test("identifyFeature：User-Agent 认不出来时，再看请求体里的 group id（真实抓包里的三个）", () => {
	assert.equal(identifyFeature("", withGroup("siri.multimodal.noRTI")), "chat");
	assert.equal(identifyFeature("", withGroup("compose_none")), "compose");
	assert.equal(identifyFeature("", withGroup("siri.visualIntelligenceCamera")), "vision", "视觉智能的 group id 也以 siri. 开头，但要认成视觉智能");
	assert.equal(identifyFeature("Mozilla/5.0", withGroup("compose_formal")), "compose");
	assert.equal(identifyFeature(undefined, withGroup("COMPOSE_none")), "compose");
});

test("identifyFeature：User-Agent 优先；什么都认不出就按 Siri 对话（和只有这一种请求时一样）", () => {
	assert.equal(identifyFeature(VISION, withGroup("compose_none")), "vision", "User-Agent 说的算");
	for (const [agent, body] of [["", undefined], [undefined, null], ["curl/8.0", {}], ["Safari", withGroup("something.else")], [null, withGroup(7)], ["SiriFoo", withGroup("")]]) {
		assert.equal(identifyFeature(agent, body), "chat", JSON.stringify([agent, body]));
	}
	assert.equal(identifyFeature("SiriusXM"), "chat", "只认「Siri」这个完整的词开头，其余也是退回 Siri 对话");
});

test("headerOf：请求头的名字不区分大小写（HTTP/2 是小写，HTTP/1.1 可能带大写）；没有时是空字符串", () => {
	assert.equal(headerOf({ "user-agent": "A" }, "User-Agent"), "A");
	assert.equal(headerOf({ "User-Agent": "B" }, "user-agent"), "B");
	assert.equal(headerOf({ "USER-AGENT": "C" }, "user-agent"), "C");
	assert.equal(headerOf({}, "user-agent"), "");
	assert.equal(headerOf(undefined, "user-agent"), "");
	assert.equal(headerOf(null, "user-agent"), "");
	assert.equal(headerOf({ "x-n": 5 }, "x-n"), "5");
});
