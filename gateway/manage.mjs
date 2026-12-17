import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import qrcode from "./qr.generated.mjs";
import { join } from "node:path";

const hash = value => createHash("sha256").update(value).digest();
const equal = (a,b) => typeof a === "string" && timingSafeEqual(hash(a),hash(b));
const adminPage = readFileSync(new URL("./manage.html",import.meta.url),"utf8");
const modelPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/;
const setupPage = readFileSync(new URL("./setup.html",import.meta.url),"utf8");
const publicOrigin = "https://siri.cw-info.top";
// This independent ID lets the private dashboard detect replacement without exposing the digest.
const grant = digest => ({digest,grantId:randomBytes(16).toString("hex"),persistent:true});

// For a dedicated single-user deployment only. The admin host is served exclusively
// through Tailscale Serve. Client-supplied identity headers are removed at public ingress.
export function management({directory, origin, user, imageModel = "", transport = fetch, now = Date.now}) {
	if (!directory || new URL(origin).origin !== origin || !origin.startsWith("https://") || !user) throw new Error();
	const csrf = randomBytes(32).toString("hex");
	const load = name => existsSync(join(directory,name)) ? JSON.parse(readFileSync(join(directory,name),"utf8")) : null;
	function write(name,data) {
		const tmp = join(directory, name+"."+randomBytes(8).toString("hex"));
		writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:"wx",flush:true});
		renameSync(tmp,join(directory,name));
	}
	let provider = load("provider.json");
	let device = load("device.json");
	if (imageModel && imageModel !== "gpt-image-2.6-flare") throw new Error("Invalid managed drawing model");
	const profiles = () => provider ? {default:imageModel ? {
		...provider, ImageProvider:"openai", ImageModel:imageModel, DirectDrawing:true,
	} : provider} : {};
	const validDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
	// Preserve only an unexpired legacy device. Never issue a new bearer during migration.
	if (validDigest(device?.digest) && Number.isSafeInteger(device.until) && device.until > now()
		&& !("persistent" in device) && !("grantId" in device)) {
		device = grant(device.digest);
		write("device.json",device);
	}
	const active = () => device?.persistent === true && !("until" in device) && validDigest(device.digest)
		&& typeof device.grantId === "string" && /^[a-f0-9]{32}$/.test(device.grantId);
	function authorized(header) {
		return active() && typeof header === "string" && /^Bearer sr_[a-f0-9]{64}$/.test(header)
			&& timingSafeEqual(hash(header.slice(7)),Buffer.from(device.digest,"hex"));
	}
	// Keep only one pending ticket digest in process memory. Claim synchronously
	// so concurrent requests cannot both rotate the device.
	let pending;
	function issue(update) {
		const credential = "sr_"+randomBytes(32).toString("hex");
		const next = grant(hash(credential).toString("hex"));
		write("device.json",next);
		device = next;
		pending = null;
		update(profiles());
		return credential;
	}
	function claim(ticket,update) {
		if (busy || !pending || now() >= pending.until || typeof ticket !== "string" ||
			!/^p_[a-f0-9]{48}$/.test(ticket) || !timingSafeEqual(hash(ticket),pending.digest)) return null;
		const credential = issue(update);
		return {ok:true,credential,configured:Boolean(provider),persistent:true};
	}
	function setup(res) {
		const nonce = randomBytes(24).toString("hex");
		res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"no-referrer",
			"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src https://siri-panel.cw-info.top; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'",
			"X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow"});
		res.end(setupPage.replaceAll("__NONCE__",nonce));
	}
	function status() {
		return {configured:Boolean(provider), imageModel:provider ? imageModel : "", model:provider?.OpenAIModel || "gpt-5-mini",
			grantId:active()?device.grantId:null, gateway:publicOrigin,pendingUntil:pending?.until > now()?pending.until:0};
	}
	let busy = false;
	async function manage(req,res,read,update,recent) {
		const send = (code,value) => {
			res.writeHead(code,{"Content-Type":"application/json; charset=utf-8"});
			res.end(JSON.stringify(value));
		};
		if (req.headers["x-siri-public"] || req.headers["tailscale-user-login"] !== user || req.headers.host !== new URL(origin).host)
			return send(403,{ok:false});
		if (req.method === "GET" && req.url === "/") {
			const nonce = randomBytes(24).toString("hex");
			res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"no-referrer",
				"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'",
				"X-Frame-Options":"DENY"});
			return res.end(adminPage.replaceAll("__NONCE__",nonce).replace("__CSRF__",csrf));
		}
		if (req.method !== "POST" || req.headers.origin !== origin || !equal(req.headers["x-admin"],csrf)
			|| req.headers["content-type"] !== "application/json") return send(403,{ok:false});
		if (busy) return send(409,{ok:false});
		busy = true;
		try {
			const body = JSON.parse(await read(req,4096));
			let credential, pairing;
			switch(req.url) {
				case "/admin/status": return send(200,{...status(),recent});
				case "/admin/model": {
					const {key,model} = body;
					if (typeof key !== "string" || !/^sk-[a-zA-Z0-9_-]{20,500}$/.test(key) || typeof model !== "string" || !modelPattern.test(model) || model.startsWith("sk-"))
						return send(400,{ok:false});
					// Validate access without sending prompts or running a billable completion.
					const response = await transport("https://api.openai.com/v1/models/"+encodeURIComponent(model),
						{headers:{Authorization:"Bearer "+key},redirect:"error",signal:AbortSignal.timeout(12000)});
					if (!response.ok || (await response.json()).id !== model) {
						await response.body?.cancel().catch(()=>{});
						return send(422,{ok:false});
					}
					const next = {Provider:"openai",OpenAIKey:key,OpenAIModel:model};
					write("provider.json",next);
					provider = next;
					pending = null;
					update(profiles());
					break;
				}
				case "/admin/pair": {
					const ticket = "p_"+randomBytes(24).toString("hex");
					const url = publicOrigin+"/setup#pair="+ticket;
					const qr = qrcode(0,"M");
					qr.addData(url);
					qr.make();
					const rows = Array.from({length:qr.getModuleCount()},(_,y)=>
						Array.from({length:qr.getModuleCount()},(_,x)=>qr.isDark(y,x)?"1":"0").join(""));
					pending = {digest:hash(ticket),until:now()+300000};
					pairing = {url,rows};
					break;
				}
				case "/admin/cancel":
					pending = null;
					break;
				case "/admin/issue":
					credential = issue(update);
					break;
				case "/admin/revoke":
					pending = null;
					write("device.json",null);
					device = null;
					update(profiles());
					break;
				case "/admin/disable":
					pending = null;
					write("provider.json",null);
					provider = null;
					update({});
					break;
				default: return send(404,{ok:false});
			}
			return send(200,{...status(),credential,pairing});
		} catch { return send(502,{ok:false}); }
		finally { busy = false; }
	}
	return { profiles, authorized, manage, active, setup, claim };
}
