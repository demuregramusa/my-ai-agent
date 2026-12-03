import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Llms, ProviderSettingsManager } from "@cline/core";
import { afterEach, describe, expect, it } from "vitest";
import {
	DEFAULT_DEMUREGRAM_PLATFORM_API_URL,
	DEFAULT_DEMUREGRAM_PLATFORM_MODEL,
	DEMUREGRAM_PLATFORM_MODELS,
	DEMUREGRAM_PLATFORM_PROVIDER_ID,
	ensureDemuregramPlatformProvider,
	resolveDemuregramPlatformConfig,
} from "./platform-provider";

const tempDirs: string[] = [];

function createTempManager(): ProviderSettingsManager {
	const dir = mkdtempSync(join(tmpdir(), "demuregram-platform-test-"));
	tempDirs.push(dir);
	return new ProviderSettingsManager({
		filePath: join(dir, "providers.json"),
		dataDir: dir,
	});
}

afterEach(() => {
	Llms.unregisterProvider(DEMUREGRAM_PLATFORM_PROVIDER_ID);
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) {
			rmSync(dir, { recursive: true, force: true });
		}
	}
});

describe("resolveDemuregramPlatformConfig", () => {
	it("uses production Demuregram Platform defaults when env vars are unset", () => {
		const config = resolveDemuregramPlatformConfig({});
		expect(config).toEqual({
			providerId: DEMUREGRAM_PLATFORM_PROVIDER_ID,
			providerName: "Demuregram Platform",
			baseUrl: DEFAULT_DEMUREGRAM_PLATFORM_API_URL,
			apiKey: undefined,
			defaultModelId: DEFAULT_DEMUREGRAM_PLATFORM_MODEL,
			models: [...DEMUREGRAM_PLATFORM_MODELS],
		});
	});

	it("accepts platform env overrides and trims trailing slashes", () => {
		const config = resolveDemuregramPlatformConfig({
			DEMUREGRAM_PLATFORM_API_URL: "https://staging.demuregram.com/api/v1///",
			DEMUREGRAM_PLATFORM_API_KEY: "cdpi_test_123",
			DEMUREGRAM_PLATFORM_MODEL: "chatdpi-sovereign",
		});
		expect(config.baseUrl).toBe("https://staging.demuregram.com/api/v1");
		expect(config.apiKey).toBe("cdpi_test_123");
		expect(config.defaultModelId).toBe("chatdpi-sovereign");
		expect(config.models).toEqual([...DEMUREGRAM_PLATFORM_MODELS]);
	});
});

describe("ensureDemuregramPlatformProvider", () => {
	it("registers Demuregram Platform with env API key and sets it as default on fresh setup", async () => {
		const manager = createTempManager();
		const result = await ensureDemuregramPlatformProvider(manager, {
			DEMUREGRAM_PLATFORM_API_KEY: "cdpi_live_from_env",
		});

		expect(result).toEqual({
			providerId: DEMUREGRAM_PLATFORM_PROVIDER_ID,
			registered: true,
			apiKeyConfigured: true,
		});

		const saved = manager.getProviderSettings(DEMUREGRAM_PLATFORM_PROVIDER_ID);
		expect(saved?.apiKey).toBe("cdpi_live_from_env");
		expect(saved?.baseUrl).toBe(DEFAULT_DEMUREGRAM_PLATFORM_API_URL);
		expect(saved?.model).toBe(DEFAULT_DEMUREGRAM_PLATFORM_MODEL);
		expect(manager.getLastUsedProviderSettings()?.provider).toBe(
			DEMUREGRAM_PLATFORM_PROVIDER_ID,
		);
		expect(Llms.hasProvider(DEMUREGRAM_PLATFORM_PROVIDER_ID)).toBe(true);
	});

	it("preserves user-configured API keys and lastUsedProvider across restarts", async () => {
		const manager = createTempManager();
		manager.saveProviderSettings({
			provider: "anthropic",
			apiKey: "sk-ant-existing",
			model: "claude-sonnet-4-5",
		});
		manager.saveProviderSettings(
			{
				provider: DEMUREGRAM_PLATFORM_PROVIDER_ID,
				apiKey: "cdpi_user_override",
				baseUrl: "https://platform.demuregram.com/api/v1",
				model: "chatdpi-velocity",
			},
			{ setLastUsed: false },
		);

		const result = await ensureDemuregramPlatformProvider(manager, {
			DEMUREGRAM_PLATFORM_API_KEY: "cdpi_env_should_not_overwrite",
		});

		expect(result.apiKeyConfigured).toBe(true);
		const saved = manager.getProviderSettings(DEMUREGRAM_PLATFORM_PROVIDER_ID);
		expect(saved?.apiKey).toBe("cdpi_user_override");
		expect(saved?.model).toBe("chatdpi-velocity");
		expect(manager.getLastUsedProviderSettings()?.provider).toBe("anthropic");
	});

	it("backfills env API key when platform provider was registered without a key", async () => {
		const manager = createTempManager();
		await ensureDemuregramPlatformProvider(manager, {});
		expect(
			manager.getProviderSettings(DEMUREGRAM_PLATFORM_PROVIDER_ID)?.apiKey,
		).toBeUndefined();

		const second = await ensureDemuregramPlatformProvider(manager, {
			CHATDPI_API_KEY: "cdpi_added_later",
		});
		expect(second.apiKeyConfigured).toBe(true);
		expect(
			manager.getProviderSettings(DEMUREGRAM_PLATFORM_PROVIDER_ID)?.apiKey,
		).toBe("cdpi_added_later");
	});
});
