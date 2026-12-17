import { PANEL_HOST } from "./constants.mjs";
export const PANEL = "https://" + PANEL_HOST;
const STORE = "SiriLLM.v2.client";
export const switches = ["chat","compose","vision","draw","history"];

export function config(value) {
	if (!value || typeof value !== "object" || Object.keys(value).some(k => !["origin","name","device",...switches].includes(k))) throw new Error();
	const { origin, name } = value;
	// Exact, origin-only HTTPS. No credentials, query, URL path, IP literals or fragments.
	if (typeof origin !== "string" || origin.length > 260 || !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::[1-9]\d{0,4})?$/.test(origin)) throw new Error();
	if (origin === PANEL || origin.startsWith(PANEL+":") || /\.(invalid|localhost|qianwen\.com)(:|$)/.test(origin) || Number(origin.split(":")[2]) > 65535) throw new Error();
	if (typeof name !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(name)) throw new Error();
	const result = { origin, name };
	if (value.device) {
		if (origin !== "https://siri.cw-info.top" || typeof value.device !== "string" || !/^sr_[a-f0-9]{64}$/.test(value.device)) throw new Error();
		result.device = value.device;
	}
	for (const key of switches) result[key] = value[key] === true;
	return result;
}

export function current() {
	const raw = $persistentStore.read(STORE);
	return raw ? config(JSON.parse(raw)) : null;
}

export function save(settings) {
	const text = settings ? JSON.stringify(config(settings)) : "";
	if (!$persistentStore.write(text, STORE) || ($persistentStore.read(STORE) || "") !== text) throw new Error();
}

// Explicit migration action only. Never read the old credentials into the panel.
export function eraseLegacy() {
	const raw = $persistentStore.read("SiriLLM");
	let entries = [];
	try { entries = JSON.parse(raw || "{}").images ?? []; } catch { throw new Error(); }
	if (!Array.isArray(entries)) throw new Error();
	const keys = ["SiriLLMSettings","SiriLLMSessions","SiriLLMPanelToken"];
	for (const entry of entries) {
		const id = typeof entry === "string" ? entry : entry.id;
		if (!/^[a-f0-9]{32}$/.test(id)) throw new Error();
		for (const suffix of ["","_1","_2","_3"]) keys.push("SiriLLMImage_" + id + suffix);
	}
	for (const k of [...keys,"SiriLLM"]) {
		if (!$persistentStore.write("", k) || $persistentStore.read(k)) throw new Error();
	}
}

export function gateway(settings, action, data = {}) {
	const { origin,device } = config(settings);
	if (action === "pair") {
		if (origin !== "https://siri.cw-info.top" || device || !/^p_[a-f0-9]{48}$/.test(data.ticket)) throw new Error();
	} else if (!["status","ask","clear"].includes(action)) throw new Error();
	return new Promise((resolve, reject) => {
		$httpClient.post({
			url: origin + "/siri/" + action, timeout: action === "ask" ? 100 : 10,
			"auto-redirect": false, redirection: false, "auto-cookie": false,
			headers: {...(device && {Authorization:"Bearer " + device}), "Content-Type":"application/json", "X-Siri-Client":"2", Accept:"application/json"},
			body: JSON.stringify(data),
		}, (error, response, body) => {
			try {
				if (error || Number(response?.status ?? response?.statusCode) !== 200 || typeof body !== "string" || body.length > 1_200_000) throw new Error();
				const json = JSON.parse(body);
				if (json.ok !== true) throw new Error();
				resolve(json);
			} catch { reject(new Error()); }
		});
	});
}

export function finish(status, body, type = "text/plain", extra = {}) {
	$done({ response: { status, headers: { "Cache-Control":"no-store", "Content-Type": type + "; charset=utf-8",
		"X-Content-Type-Options":"nosniff", "Referrer-Policy":"no-referrer", ...extra }, body } });
}
