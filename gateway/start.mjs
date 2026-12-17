import { readFileSync } from "node:fs";
import { management } from "./manage.mjs";
import { createGateway } from "./service.mjs";

try {
	const env = process.env;
	const admin = env.SIRI_ADMIN_ORIGIN ? management({
		directory:env.STATE_DIRECTORY, imageModel:env.SIRI_IMAGE_MODEL, origin:env.SIRI_ADMIN_ORIGIN, user:env.SIRI_ACCESS_USER,
	}) : null;
	const profiles = admin ? admin.profiles() : env.SIRI_CONFIG ? JSON.parse(readFileSync(env.SIRI_CONFIG, "utf8")) : {
		default: { Provider:"openai", OpenAIKey: env.OPENAI_API_KEY, OpenAIModel: env.SIRI_MODEL },
	};
	const port = Number(env.PORT || 8787);
	if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error();
	const server = createGateway({admin, user:env.SIRI_ACCESS_USER, profiles, historySeconds:Number(env.SIRI_HISTORY_SECONDS || 0)});
	server.listen(port, "127.0.0.1", () => console.log("Siri gateway ready on loopback port " + port));
} catch {
	console.error("检查 SIRI_ACCESS_USER、模型密钥、配置文件及端口。未启动服务。");
	process.exitCode = 1;
}
