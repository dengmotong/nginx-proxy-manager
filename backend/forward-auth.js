import express from "express";
import { authorizeForwardAuth } from "./internal/forward-auth.js";
import { global as logger } from "./logger.js";

const LOOPBACK = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

/**
 * Tiny listener used only by proxy host templates as the auth_request target.
 * It is bound to 127.0.0.1 and refuses anything that is not a local subrequest,
 * so it is not reachable through the admin UI or from the network.
 */
export const startForwardAuthServer = (port = Number.parseInt(process.env.FORWARD_AUTH_PORT || "3001", 10)) => {
	const app = express();
	app.disable("x-powered-by");

	app.all("/auth", async (req, res) => {
		if (!LOOPBACK.includes(req.socket.remoteAddress || "")) {
			res.sendStatus(403);
			return;
		}

		try {
			const result = await authorizeForwardAuth(req.headers);
			for (const [name, value] of Object.entries(result.headers || {})) {
				res.setHeader(name, value);
			}
			res.status(result.status).send();
		} catch (err) {
			logger.error("Forward auth listener error:", err.message);
			res.sendStatus(500);
		}
	});

	return new Promise((resolve) => {
		const server = app.listen(port, "127.0.0.1", () => {
			logger.info(`Forward auth listener on 127.0.0.1:${port} ...`);
			resolve(server);
		});
		server.on("error", (err) => {
			logger.error(`Forward auth listener could not start on port ${port}: ${err.message}`);
			resolve(null);
		});
	});
};
