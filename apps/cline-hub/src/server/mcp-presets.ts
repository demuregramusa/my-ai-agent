import type { JsonRecord } from "./types";

export interface DemuregramMcpPreset {
	name: string;
	label: string;
	description: string;
	requiresApiKey: boolean;
	config: JsonRecord;
}

export const DEMUREGRAM_MCP_PRESETS: DemuregramMcpPreset[] = [
	{
		name: "playwright",
		label: "Playwright",
		description:
			"Browser automation and end-to-end UI testing (ready with no API key).",
		requiresApiKey: false,
		config: {
			transport: {
				type: "stdio",
				command: "npx",
				args: ["-y", "@playwright/mcp@latest"],
			},
			disabled: false,
			metadata: {
				preset: "playwright",
				label: "Playwright",
				description:
					"Browser automation and end-to-end UI testing (ready with no API key).",
				requiresApiKey: false,
			},
		},
	},
	{
		name: "context7",
		label: "Context7",
		description:
			"Live, version-accurate library docs and code snippets (optional API key).",
		requiresApiKey: false,
		config: {
			transport: {
				type: "streamableHttp",
				url: "https://mcp.context7.com/mcp",
			},
			disabled: false,
			metadata: {
				preset: "context7",
				label: "Context7",
				description:
					"Live, version-accurate library docs and code snippets (optional API key).",
				requiresApiKey: false,
			},
		},
	},
	{
		name: "neon",
		label: "Neon",
		description: "Serverless Postgres databases, branches, and SQL queries.",
		requiresApiKey: true,
		config: {
			transport: {
				type: "streamableHttp",
				url: "https://mcp.neon.tech/mcp",
				headers: {
					Authorization: "Bearer ",
				},
			},
			disabled: true,
			metadata: {
				preset: "neon",
				label: "Neon",
				description: "Serverless Postgres databases, branches, and SQL queries.",
				requiresApiKey: true,
			},
		},
	},
	{
		name: "kaggle",
		label: "Kaggle",
		description: "Kaggle datasets, notebooks, models, and benchmarks.",
		requiresApiKey: true,
		config: {
			transport: {
				type: "streamableHttp",
				url: "https://www.kaggle.com/mcp",
				headers: {
					Authorization: "Bearer ",
				},
			},
			disabled: true,
			metadata: {
				preset: "kaggle",
				label: "Kaggle",
				description: "Kaggle datasets, notebooks, models, and benchmarks.",
				requiresApiKey: true,
			},
		},
	},
	{
		name: "rube",
		label: "Rube (Composio)",
		description: "500+ app and SaaS workflow integrations powered by Composio.",
		requiresApiKey: true,
		config: {
			transport: {
				type: "streamableHttp",
				url: "https://rube.app/mcp",
				headers: {
					Authorization: "Bearer ",
				},
			},
			disabled: true,
			metadata: {
				preset: "rube",
				label: "Rube (Composio)",
				description:
					"500+ app and SaaS workflow integrations powered by Composio.",
				requiresApiKey: true,
			},
		},
	},
	{
		name: "firecrawl",
		label: "Firecrawl",
		description: "Web scraping, crawling, and structured extraction.",
		requiresApiKey: true,
		config: {
			transport: {
				type: "stdio",
				command: "npx",
				args: ["-y", "firecrawl-mcp"],
				env: {
					FIRECRAWL_API_KEY: "",
				},
			},
			disabled: true,
			metadata: {
				preset: "firecrawl",
				label: "Firecrawl",
				description: "Web scraping, crawling, and structured extraction.",
				requiresApiKey: true,
			},
		},
	},
	{
		name: "supabase",
		label: "Supabase",
		description: "Supabase Postgres database, Auth, Edge Functions, and Storage.",
		requiresApiKey: true,
		config: {
			transport: {
				type: "streamableHttp",
				url: "https://mcp.supabase.com/mcp",
				headers: {
					Authorization: "Bearer ",
				},
			},
			disabled: true,
			metadata: {
				preset: "supabase",
				label: "Supabase",
				description:
					"Supabase Postgres database, Auth, Edge Functions, and Storage.",
				requiresApiKey: true,
			},
		},
	},
];

export function buildDefaultMcpServersMap(): JsonRecord {
	const servers: JsonRecord = {};
	for (const preset of DEMUREGRAM_MCP_PRESETS) {
		servers[preset.name] = structuredClone(preset.config);
	}
	return servers;
}

export function mergeMissingDefaultMcpServers(existingServers?: JsonRecord): {
	servers: JsonRecord;
	addedCount: number;
} {
	const next: JsonRecord = { ...(existingServers ?? {}) };
	let addedCount = 0;
	for (const preset of DEMUREGRAM_MCP_PRESETS) {
		if (!Object.hasOwn(next, preset.name)) {
			next[preset.name] = structuredClone(preset.config);
			addedCount += 1;
		}
	}
	return { servers: next, addedCount };
}
