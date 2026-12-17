// 先看系统组件名，再兼容旧版请求体标识。
export function identifyFeature(userAgent, body) {
	const agent = String(userAgent ?? "").trim();
	if (/^VisualIntelligence\b/i.test(agent)) return "vision";
	if (/^WritingTools\b/i.test(agent)) return "compose";
	if (/^Siri\b/i.test(agent)) return "chat";
	const group = body?.configuration?.response_configuration_group_id ?? "";
	return /visualintelligence/i.test(group) ? "vision" : /^compose/i.test(group) ? "compose" : "chat";
}
