/**
 * Forward authentication checks for proxy hosts.
 *
 * Tinyauth authenticates the request (cookie or basic auth). This module then
 * authorizes it: the username Tinyauth returns must be listed on the proxy host
 * row, so the allowed users live with the NPM proxy rule instead of a second
 * copy in Tinyauth's own config.
 */

import { global as logger } from "../logger.js";
import proxyHostModel from "../models/proxy_host.js";

const TINYAUTH_INTERNAL_URL = process.env.TINYAUTH_INTERNAL_URL || "http://127.0.0.1:3005";
const TINYAUTH_EXTERNAL_URL = process.env.TINYAUTH_EXTERNAL_URL || "https://auth.thelittlered.xyz:10443";
const CACHE_TTL_MS = 2000;
// Basic auth headers are only forwarded when explicitly enabled: a browser with
// stale cached Basic credentials for the site would otherwise turn every page
// request into a failed login attempt and lock the account.
const FORWARD_BASIC = process.env.FORWARD_AUTH_BASIC === "true";

let cache = { at: 0, hosts: new Map() };
let loading = null;

/**
 * Called after a proxy host is created, updated or deleted so the next auth
 * request sees the new allow list immediately.
 */
export const clearSsoCache = () => {
	cache = { at: 0, hosts: new Map() };
};

const loadHosts = async () => {
	if (Date.now() - cache.at < CACHE_TTL_MS) {
		return cache.hosts;
	}
	if (loading) {
		return loading;
	}

	loading = (async () => {
		try {
			const rows = await proxyHostModel
				.query()
				.select("domain_names", "sso_users")
				.where("is_deleted", 0)
				.andWhere("enabled", 1);

			const hosts = new Map();
			for (const row of rows) {
				const users = String(row.sso_users || "")
					.split(",")
					.map((name) => name.trim())
					.filter(Boolean);
				for (const name of row.domain_names || []) {
					hosts.set(String(name).toLowerCase(), users);
				}
			}
			cache = { at: Date.now(), hosts };
			return hosts;
		} finally {
			loading = null;
		}
	})();

	return loading;
};

const hostFromUrl = (value) => {
	try {
		return new URL(value).hostname.toLowerCase();
	} catch {
		return "";
	}
};

/**
 * Exact match wins over a wildcard entry, like nginx's server_name.
 *
 * @param   {Map}     hosts
 * @param   {String}  host
 * @returns {Array|null} allowed user names, or null when no host matches
 */
export const findAllowedUsers = (hosts, host) => {
	if (hosts.has(host)) {
		return hosts.get(host);
	}
	let match = null;
	for (const [name, users] of hosts) {
		if (name.startsWith("*.") && host.endsWith(name.slice(1))) {
			match = users;
		}
	}
	return match;
};

/**
 * Runs the auth_request subrequest: authenticate with Tinyauth, then check the
 * username against the host's allow list.
 *
 * @param   {Object}  headers  request headers from the nginx internal location
 * @returns {Promise<{status: Number, headers: Object}>}
 */
export const authorizeForwardAuth = async (headers) => {
	const originalUrl = headers["x-original-url"];

	if (!originalUrl) {
		return { status: 400, headers: {} };
	}

	const forward = {};
	for (const name of [
		"x-original-url",
		"x-original-method",
		"x-forwarded-for",
		"x-forwarded-proto",
		"x-real-ip",
		"cookie",
		"user-agent",
	]) {
		if (typeof headers[name] !== "undefined") {
			forward[name] = headers[name];
		}
	}

	if (FORWARD_BASIC && typeof headers.authorization !== "undefined") {
		forward.authorization = headers.authorization;
	}

	let response;
	try {
		response = await fetch(`${TINYAUTH_INTERNAL_URL}/api/auth/nginx`, {
			headers: forward,
			redirect: "manual",
			signal: AbortSignal.timeout(5000),
		});
	} catch (err) {
		logger.error("Forward auth: Tinyauth request failed:", err.message);
		return { status: 503, headers: {} };
	}

	const redirect = response.headers.get("x-tinyauth-location");

	if (response.status < 200 || response.status >= 300) {
		// 401 = needs login, 403 = denied by Tinyauth; anything else fails closed.
		const status = response.status === 401 || response.status === 403 ? response.status : 401;
		return { status, headers: redirect ? { "x-tinyauth-location": redirect } : {} };
	}

	const user = response.headers.get("remote-user") || "";
	if (!user) {
		return { status: 401, headers: {} };
	}

	const host = hostFromUrl(originalUrl);
	if (!host) {
		return { status: 400, headers: {} };
	}

	const allowed = findAllowedUsers(await loadHosts(), host);

	if (allowed === null) {
		// The host has no NPM row we can see: deny rather than guess.
		logger.error(`Forward auth: no proxy host found for ${host}, denying`);
		return { status: 403, headers: {} };
	}

	if (allowed.length > 0 && !allowed.includes(user)) {
		const resource = encodeURIComponent(host.split(".")[0]);
		return {
			status: 403,
			headers: {
				"x-tinyauth-location": `${TINYAUTH_EXTERNAL_URL}/unauthorized?resource=${resource}&username=${encodeURIComponent(user)}`,
			},
		};
	}

	const out = {};
	for (const name of ["remote-user", "remote-email", "remote-name", "remote-groups", "remote-sub"]) {
		const value = response.headers.get(name);
		if (value) {
			out[name] = value;
		}
	}

	return { status: 200, headers: out };
};
