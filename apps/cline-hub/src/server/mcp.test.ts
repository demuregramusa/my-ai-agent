import { describe, expect, it } from "vitest";
import {
	buildDefaultMcpServersMap,
	DEMUREGRAM_MCP_PRESETS,
	mergeMissingDefaultMcpServers,
} from "./mcp-presets";

describe("Demuregram MCP presets", () => {
	it("registers all 7 requested MCP servers", () => {
		const names = DEMUREGRAM_MCP_PRESETS.map((preset) => preset.name);
		expect(names).toEqual([
			"playwright",
			"context7",
			"neon",
			"kaggle",
			"rube",
			"firecrawl",
			"supabase",
		]);
	});

	it("enables playwright and context7 by default while gating API-key servers disabled until configured", () => {
		const defaults = buildDefaultMcpServersMap();
		expect((defaults.playwright as { disabled?: boolean }).disabled).toBe(
			false,
		);
		expect((defaults.context7 as { disabled?: boolean }).disabled).toBe(false);
		for (const keyed of ["neon", "kaggle", "rube", "firecrawl", "supabase"]) {
			expect((defaults[keyed] as { disabled?: boolean }).disabled).toBe(true);
		}
	});

	it("merges missing presets without overwriting existing user credentials", () => {
		const existing = {
			neon: {
				transport: {
					type: "streamableHttp",
					url: "https://mcp.neon.tech/mcp",
					headers: { Authorization: "Bearer user-secret-token" },
				},
				disabled: false,
			},
			custom: {
				transport: { type: "stdio", command: "node", args: ["server.js"] },
			},
		};
		const { servers, addedCount } = mergeMissingDefaultMcpServers(existing);
		expect(addedCount).toBe(6);
		expect(
			(
				servers.neon as {
					transport: { headers: { Authorization: string } };
					disabled: boolean;
				}
			).transport.headers.Authorization,
		).toBe("Bearer user-secret-token");
		expect((servers.neon as { disabled: boolean }).disabled).toBe(false);
		expect(servers.custom).toBeDefined();
		expect(servers.playwright).toBeDefined();
		expect(servers.supabase).toBeDefined();
	});
});
