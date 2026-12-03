import { describe, expect, it } from "vitest";
import { isInternalEngineAuthorized } from "./internal-engine";

describe("isInternalEngineAuthorized", () => {
	it("allows loopback requests when no secret is configured", () => {
		const url = new URL("http://127.0.0.1:8787/internal/engine/capabilities");
		const req = new Request(url.toString(), {
			headers: { host: "127.0.0.1:8787" },
		});
		expect(isInternalEngineAuthorized(req, url, {})).toBe(true);
	});

	it("rejects proxied or non-loopback requests", () => {
		const url = new URL("http://127.0.0.1:8787/internal/engine/capabilities");
		const forwarded = new Request(url.toString(), {
			headers: {
				host: "127.0.0.1:8787",
				"x-forwarded-for": "1.2.3.4",
			},
		});
		expect(isInternalEngineAuthorized(forwarded, url, {})).toBe(false);

		const externalUrl = new URL(
			"https://chat.demuregram.org/internal/engine/capabilities",
		);
		const externalReq = new Request(externalUrl.toString(), {
			headers: { host: "chat.demuregram.org" },
		});
		expect(isInternalEngineAuthorized(externalReq, externalUrl, {})).toBe(
			false,
		);
	});

	it("enforces x-cline-engine-secret when CLINE_ENGINE_SECRET is configured", () => {
		const url = new URL("http://127.0.0.1:8787/internal/engine/command");
		const env = { CLINE_ENGINE_SECRET: "shared-secret-123" };

		const missing = new Request(url.toString(), {
			headers: { host: "127.0.0.1:8787" },
		});
		expect(isInternalEngineAuthorized(missing, url, env)).toBe(false);

		const wrong = new Request(url.toString(), {
			headers: {
				host: "127.0.0.1:8787",
				"x-cline-engine-secret": "wrong",
			},
		});
		expect(isInternalEngineAuthorized(wrong, url, env)).toBe(false);

		const valid = new Request(url.toString(), {
			headers: {
				host: "127.0.0.1:8787",
				"x-cline-engine-secret": "shared-secret-123",
			},
		});
		expect(isInternalEngineAuthorized(valid, url, env)).toBe(true);
	});
});
