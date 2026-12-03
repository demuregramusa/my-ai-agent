import process from "node:process";
import {
	addLocalProvider,
	ensureCustomProvidersLoaded,
	Llms,
	type ProviderSettingsManager,
} from "@cline/core";

export const DEMUREGRAM_PLATFORM_PROVIDER_ID = "demuregram";
export const DEMUREGRAM_PLATFORM_PROVIDER_NAME = "Demuregram Platform";
export const DEFAULT_DEMUREGRAM_PLATFORM_API_URL =
	"https://platform.demuregram.com/api/v1";
export const DEFAULT_DEMUREGRAM_PLATFORM_MODEL = "chatdpi-nexus";
export const DEMUREGRAM_PLATFORM_MODELS = [
	"chatdpi-nexus",
	"chatdpi-sovereign",
	"chatdpi-velocity",
] as const;

export interface DemuregramPlatformConfig {
	providerId: string;
	providerName: string;
	baseUrl: string;
	apiKey?: string;
	defaultModelId: string;
	models: string[];
}

function trimTrailingSlashes(url: string): string {
	return url.replace(/\/+$/, "");
}

function readFirstEnv(
	env: NodeJS.ProcessEnv,
	names: readonly string[],
): string | undefined {
	for (const name of names) {
		const value = env[name]?.trim();
		if (value) return value;
	}
	return undefined;
}

export function resolveDemuregramPlatformConfig(
	env: NodeJS.ProcessEnv = process.env,
): DemuregramPlatformConfig {
	const rawBaseUrl =
		readFirstEnv(env, ["DEMUREGRAM_PLATFORM_API_URL", "CHATDPI_API_URL"]) ??
		DEFAULT_DEMUREGRAM_PLATFORM_API_URL;
	const baseUrl =
		trimTrailingSlashes(rawBaseUrl) || DEFAULT_DEMUREGRAM_PLATFORM_API_URL;
	const apiKey = readFirstEnv(env, [
		"DEMUREGRAM_PLATFORM_API_KEY",
		"CHATDPI_API_KEY",
		"PLATFORM_API_KEY",
	]);
	const requestedDefaultModel =
		readFirstEnv(env, ["DEMUREGRAM_PLATFORM_MODEL", "CHATDPI_MODEL"]) ??
		DEFAULT_DEMUREGRAM_PLATFORM_MODEL;
	const models = DEMUREGRAM_PLATFORM_MODELS.includes(
		requestedDefaultModel as (typeof DEMUREGRAM_PLATFORM_MODELS)[number],
	)
		? [...DEMUREGRAM_PLATFORM_MODELS]
		: [requestedDefaultModel, ...DEMUREGRAM_PLATFORM_MODELS];

	return {
		providerId: DEMUREGRAM_PLATFORM_PROVIDER_ID,
		providerName: DEMUREGRAM_PLATFORM_PROVIDER_NAME,
		baseUrl,
		apiKey,
		defaultModelId: requestedDefaultModel,
		models,
	};
}

/**
 * Ensure the Demuregram Platform OpenAI-compatible provider is registered on
 * startup. Preserves any API key/baseUrl/model already saved by the user, while
 * seeding defaults (and optional server env key fallback) for first launch.
 */
export async function ensureDemuregramPlatformProvider(
	manager: ProviderSettingsManager,
	env: NodeJS.ProcessEnv = process.env,
): Promise<{
	providerId: string;
	registered: boolean;
	apiKeyConfigured: boolean;
}> {
	await ensureCustomProvidersLoaded(manager);
	const config = resolveDemuregramPlatformConfig(env);
	const state = manager.read();
	const existing = manager.getProviderSettings(config.providerId);
	const hasAnySavedProviders = Object.keys(state.providers).length > 0;
	const hasLastUsed = Boolean(manager.getLastUsedProviderSettings());
	const hasPlatformProvider = Llms.hasProvider(config.providerId);

	if (!hasPlatformProvider) {
		const effectiveApiKey = existing?.apiKey?.trim() || config.apiKey;
		const effectiveBaseUrl = existing?.baseUrl?.trim() || config.baseUrl;
		const effectiveModel = existing?.model?.trim() || config.defaultModelId;
		await addLocalProvider(manager, {
			providerId: config.providerId,
			name: config.providerName,
			baseUrl: effectiveBaseUrl,
			apiKey: effectiveApiKey,
			models: config.models,
			defaultModelId: effectiveModel,
			protocol: "openai-chat",
			client: "openai-compatible",
			capabilities: ["streaming", "tools", "vision", "popular"],
		});

		const shouldSetDefault =
			!hasLastUsed && (Boolean(effectiveApiKey) || !hasAnySavedProviders);
		if (shouldSetDefault) {
			const created = manager.getProviderSettings(config.providerId);
			if (created) {
				manager.saveProviderSettings(created, { setLastUsed: true });
			}
		}

		return {
			providerId: config.providerId,
			registered: true,
			apiKeyConfigured: Boolean(effectiveApiKey),
		};
	}

	if (!existing) {
		manager.saveProviderSettings(
			{
				provider: config.providerId,
				apiKey: config.apiKey,
				baseUrl: config.baseUrl,
				model: config.defaultModelId,
				protocol: "openai-chat",
				client: "openai-compatible",
			},
			{
				setLastUsed:
					!hasLastUsed && (Boolean(config.apiKey) || !hasAnySavedProviders),
			},
		);
		return {
			providerId: config.providerId,
			registered: false,
			apiKeyConfigured: Boolean(config.apiKey),
		};
	}

	if (!existing.apiKey?.trim() && config.apiKey) {
		manager.saveProviderSettings(
			{
				...existing,
				apiKey: config.apiKey,
				baseUrl: existing.baseUrl?.trim() || config.baseUrl,
				model: existing.model?.trim() || config.defaultModelId,
			},
			{ setLastUsed: !hasLastUsed },
		);
		return {
			providerId: config.providerId,
			registered: false,
			apiKeyConfigured: true,
		};
	}

	return {
		providerId: config.providerId,
		registered: false,
		apiKeyConfigured: Boolean(existing.apiKey?.trim()),
	};
}
