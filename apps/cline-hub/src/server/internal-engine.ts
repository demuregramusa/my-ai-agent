import process from "node:process";
import { CORE_BUILD_VERSION, SessionSource } from "@cline/core";
import type { CoreSessionEvent } from "@cline/core";
import { listLocalProviders } from "@cline/core";
import type { AgentEvent } from "@cline/shared";
import { providerSettingsManager } from "./deps";
import { handleDesktopCommand } from "./desktop-commands";
import { createJsonResponse } from "./http";
import { syncHubHealth } from "./hub";
import { readMcpServersResponse } from "./mcp";
import { resolveLaunchContext } from "./sessions";
import type { HubContext } from "./state";
import { hubStatusPayload } from "./state-payloads";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

function stripPort(host: string): string {
	const lower = host.trim().toLowerCase();
	if (lower.startsWith("[")) {
		const end = lower.indexOf("]");
		return end !== -1 ? lower.slice(0, end + 1) : lower;
	}
	const colon = lower.lastIndexOf(":");
	return colon !== -1 ? lower.slice(0, colon) : lower;
}

export function isInternalEngineAuthorized(
	req: Request,
	url: URL,
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	// Never allow proxied external traffic into the internal engine API.
	if (
		req.headers.get("x-forwarded-for") ||
		req.headers.get("x-forwarded-host") ||
		req.headers.get("forwarded")
	) {
		return false;
	}

	const host = stripPort(req.headers.get("host") || url.hostname);
	if (!LOOPBACK_HOSTS.has(host) || !LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
		return false;
	}

	const expectedSecret = env.CLINE_ENGINE_SECRET?.trim();
	if (expectedSecret) {
		const provided = req.headers.get("x-cline-engine-secret")?.trim() ?? "";
		return provided.length > 0 && provided === expectedSecret;
	}

	return true;
}

function formatToolDelta(event: AgentEvent): string | null {
	if (event.type === "content_start" && event.contentType === "tool") {
		return `\n> Running \`${event.toolName ?? "tool"}\`...\n`;
	}
	if (event.type === "content_end" && event.contentType === "tool") {
		const toolName = event.toolName ?? "tool";
		return event.error
			? `\n> Tool \`${toolName}\` error: ${event.error}\n`
			: `\n> Tool \`${toolName}\` completed.\n`;
	}
	return null;
}

function extractTextFromAgentEvent(event: AgentEvent): string {
	if (
		event.type === "content_start" &&
		event.contentType === "text" &&
		typeof event.text === "string"
	) {
		return event.text;
	}
	return "";
}

async function handleCapabilities(ctx: HubContext): Promise<Response> {
	await syncHubHealth(ctx).catch(() => undefined);
	const status = hubStatusPayload(ctx);
	const mcpServers = readMcpServersResponse().servers;
	const providersPayload = await listLocalProviders(providerSettingsManager, {
		isClinePassEnabled: true,
	}).catch(() => ({ providers: [], settingsPath: "" }));

	return createJsonResponse({
		ok: true,
		engine: "cline-core",
		coreVersion: CORE_BUILD_VERSION,
		healthy: Boolean(status.healthy),
		connected: Boolean(status.connected),
		activeSessions: status.activeSessions ?? 0,
		mcpServers,
		providers: providersPayload.providers
			.filter((p) => p.enabled)
			.map((p) => ({
				id: p.id,
				name: p.name,
				models: p.models,
				configured: p.configured,
			})),
	});
}

async function handleCommand(ctx: HubContext, req: Request): Promise<Response> {
	let body: { command?: unknown; args?: unknown };
	try {
		body = (await req.json()) as { command?: unknown; args?: unknown };
	} catch {
		return createJsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
	}
	const command = typeof body.command === "string" ? body.command.trim() : "";
	if (!command) {
		return createJsonResponse(
			{ ok: false, error: "command is required." },
			400,
		);
	}
	const args =
		body.args && typeof body.args === "object" && !Array.isArray(body.args)
			? (body.args as Record<string, unknown>)
			: undefined;
	try {
		const result = await handleDesktopCommand(ctx, command, args);
		return createJsonResponse({ ok: true, result });
	} catch (error) {
		return createJsonResponse(
			{
				ok: false,
				error: error instanceof Error ? error.message : String(error),
			},
			500,
		);
	}
}

async function handleAgentRun(ctx: HubContext, req: Request): Promise<Response> {
	if (!ctx.cline) {
		return createJsonResponse(
			{ ok: false, error: "Agent backend engine is not connected." },
			503,
		);
	}

	let body: {
		prompt?: unknown;
		system?: unknown;
		mode?: unknown;
		providerId?: unknown;
		modelId?: unknown;
		workspaceRoot?: unknown;
		maxIterations?: unknown;
		autoApproveTools?: unknown;
		stream?: unknown;
	};
	try {
		body = (await req.json()) as typeof body;
	} catch {
		return createJsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
	}

	const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
	if (!prompt) {
		return createJsonResponse(
			{ ok: false, error: "prompt is required." },
			400,
		);
	}

	const launchContext = resolveLaunchContext(ctx, {
		provider:
			typeof body.providerId === "string" && body.providerId.trim()
				? body.providerId.trim()
				: undefined,
		model:
			typeof body.modelId === "string" && body.modelId.trim()
				? body.modelId.trim()
				: undefined,
		workspaceRoot:
			typeof body.workspaceRoot === "string" && body.workspaceRoot.trim()
				? body.workspaceRoot.trim()
				: undefined,
	});

	const mode = body.mode === "plan" ? "plan" : "act";
	const systemPrompt =
		typeof body.system === "string" ? body.system.trim() : "";
	const autoApprove = body.autoApproveTools !== false;
	const maxIterations =
		typeof body.maxIterations === "number" && Number.isFinite(body.maxIterations)
			? body.maxIterations
			: undefined;

	const { sessionId } = await ctx.cline.start({
		source: SessionSource.API,
		interactive: false,
		config: {
			workspaceRoot: launchContext.workspaceRoot,
			cwd: launchContext.cwd,
			providerId: launchContext.providerId,
			modelId: launchContext.modelId,
			systemPrompt,
			mode,
			maxIterations,
			enableTools: true,
			enableSpawnAgent: true,
			enableAgentTeams: false,
			teamName: "chatdpi-backend",
			checkpoint: { enabled: true },
		},
		toolPolicies: autoApprove
			? { "*": { autoApprove: true } }
			: { "*": { autoApprove: false } },
	});

	const wantsStream = body.stream !== false;
	const encoder = new TextEncoder();

	if (!wantsStream) {
		let collected = "";
		let doneReason = "completed";
		let runError: string | undefined;

		await new Promise<void>((resolve) => {
			let settled = false;
			const finish = () => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				unsubscribe();
				resolve();
			};
			const timer = setTimeout(finish, 120_000);
			const unsubscribe = ctx.cline!.subscribe((event: CoreSessionEvent) => {
				const payload = event.payload as Record<string, unknown> | undefined;
				if (payload?.sessionId !== sessionId) return;
				if (event.type === "chunk") {
					const chunk = (payload as Record<string, unknown>).chunk;
					if (typeof chunk === "string") collected += chunk;
				} else if (event.type === "agent_event") {
					if (event.payload.teamRole === "teammate") return;
					const ev = event.payload.event;
					const text = extractTextFromAgentEvent(ev);
					if (text) collected += text;
					if (ev.type === "done") {
						doneReason = ev.reason ?? "completed";
						finish();
					} else if (ev.type === "error" && !ev.recoverable) {
						runError = ev.error.message;
						finish();
					}
				} else if (event.type === "ended") {
					doneReason = event.payload.reason ?? doneReason;
					finish();
				}
			});

			void ctx.cline!
				.send({ sessionId, prompt, mode })
				.catch((err) => {
					runError = err instanceof Error ? err.message : String(err);
					finish();
				});
		});

		if (runError && !collected) {
			return createJsonResponse(
				{ ok: false, sessionId, error: runError },
				502,
			);
		}
		return createJsonResponse({
			ok: true,
			sessionId,
			reason: doneReason,
			text: collected,
		});
	}

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			let closed = false;
			const send = (obj: unknown) => {
				if (closed) return;
				try {
					controller.enqueue(
						encoder.encode(`data: ${JSON.stringify(obj)}\n\n`),
					);
				} catch {
					closed = true;
				}
			};
			const finish = () => {
				if (closed) return;
				clearTimeout(timer);
				unsubscribe();
				send({ type: "done", sessionId });
				closed = true;
				try {
					controller.close();
				} catch {
					// already closed
				}
			};
			const timer = setTimeout(finish, 120_000);
			const unsubscribe = ctx.cline!.subscribe((event: CoreSessionEvent) => {
				const payload = event.payload as Record<string, unknown> | undefined;
				if (payload?.sessionId !== sessionId) return;
				if (event.type === "chunk") {
					const chunk = (payload as Record<string, unknown>).chunk;
					if (typeof chunk === "string" && chunk.length > 0) {
						send({ type: "delta", delta: chunk });
					}
				} else if (event.type === "agent_event") {
					if (event.payload.teamRole === "teammate") return;
					const ev = event.payload.event;
					const text = extractTextFromAgentEvent(ev);
					if (text) send({ type: "delta", delta: text });
					const toolLine = formatToolDelta(ev);
					if (toolLine) send({ type: "delta", delta: toolLine });
					if (ev.type === "done") {
						finish();
					} else if (ev.type === "error" && !ev.recoverable) {
						send({ type: "error", message: ev.error.message });
						finish();
					}
				} else if (event.type === "ended") {
					finish();
				}
			});

			send({ type: "meta", engine: "cline-core", sessionId });
			void ctx.cline!
				.send({ sessionId, prompt, mode })
				.catch((err) => {
					send({
						type: "error",
						message: err instanceof Error ? err.message : String(err),
					});
					finish();
				});
		},
	});

	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
		},
	});
}

export async function handleInternalEngineRequest(
	ctx: HubContext,
	req: Request,
	url: URL,
): Promise<Response | null> {
	if (!url.pathname.startsWith("/internal/engine/")) {
		return null;
	}
	if (!isInternalEngineAuthorized(req, url)) {
		return createJsonResponse({ ok: false, error: "forbidden" }, 403);
	}
	if (url.pathname === "/internal/engine/capabilities" && req.method === "GET") {
		return await handleCapabilities(ctx);
	}
	if (url.pathname === "/internal/engine/command" && req.method === "POST") {
		return await handleCommand(ctx, req);
	}
	if (url.pathname === "/internal/engine/agent/run" && req.method === "POST") {
		return await handleAgentRun(ctx, req);
	}
	return createJsonResponse({ ok: false, error: "not_found" }, 404);
}
