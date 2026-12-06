import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpContext } from "./auth";
import { TOOLS, ToolError, holds } from "./tools";

type Outcome = "ok" | "forbidden" | "invalid" | "not_found" | "error";

/** Largest file handed to the AI client in one read. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Write one access-log entry, as the user. Throws if it can't: access that isn't logged
 * doesn't happen (fail closed), so callers return an error instead of the data.
 */
async function logAccess(ctx: McpContext, tool: string, args: unknown, assetIds: string[], count: number | null, outcome: Outcome) {
  const { error } = await ctx.db.rpc("log_mcp_access", {
    p_tool: tool,
    p_arguments: (args ?? {}) as never,
    p_asset_ids: assetIds,
    p_result_count: count,
    p_outcome: outcome,
  });
  if (error) throw new Error(`access log: ${error.message}`);
}

const LOG_FAILED = "Clearpath couldn't record this request in its access log, so it didn't return any data. Try again shortly.";

/** Postgres refusals map to an outcome the log and the model understand. */
function classify(e: unknown): { outcome: Outcome; message: string } {
  if (e instanceof ToolError) return { outcome: e.outcome, message: e.message };
  const msg = e instanceof Error ? e.message : String(e);
  if (/42501|permission denied|not allowed/i.test(msg)) return { outcome: "forbidden", message: "Your role can't see that." };
  return { outcome: "error", message: "Something went wrong reading Clearpath." };
}

/**
 * A server for one request and one user. Only the tools the user's roles allow are registered,
 * so tools/list shows exactly those. Every tool is read-only.
 */
export function buildServer(ctx: McpContext): McpServer {
  const server = new McpServer(
    { name: "clearpath", title: "Clearpath", version: "0.1.0" },
    {
      instructions:
        "Clearpath is a marketing compliance review tool. This connection is read-only and acts as the signed-in user: it sees exactly what they see in the app. Assets are identified by codes like AST-2041. Every request is recorded in Clearpath's access log.",
    },
  );

  for (const t of TOOLS) {
    if (!holds(ctx, t.perm)) continue;
    const ownOnly = t.perm && ctx.user.perms[t.perm] === "own";
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: ownOnly ? `${t.description} For this user: only their own or assigned assets.` : t.description,
        inputSchema: t.input,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args: Record<string, unknown>) => {
        let result: Awaited<ReturnType<typeof t.run>>;
        try {
          result = await t.run(ctx, args as never);
        } catch (e) {
          const { outcome, message } = classify(e);
          if (outcome === "error") console.error(`[mcp] ${t.name} failed`, e);
          try {
            await logAccess(ctx, t.name, args, [], null, outcome);
          } catch (logErr) {
            console.error("[mcp]", logErr);
            return { isError: true, content: [{ type: "text" as const, text: LOG_FAILED }] };
          }
          return { isError: true, content: [{ type: "text" as const, text: message }] };
        }
        try {
          await logAccess(ctx, t.name, args, result.assetIds, result.count ?? null, "ok");
        } catch (logErr) {
          console.error("[mcp]", logErr);
          return { isError: true, content: [{ type: "text" as const, text: LOG_FAILED }] };
        }
        return { content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }] };
      },
    );
  }

  if (holds(ctx, "asset.view")) {
    server.registerResource(
      "asset_file",
      new ResourceTemplate("clearpath://assets/{code}/v{version}", { list: undefined }),
      {
        title: "Asset file",
        description: "The creative itself (PDF, PNG, JPEG or HTML) for one version of an asset, e.g. clearpath://assets/AST-2041/v3.",
      },
      async (uri, vars) => {
        const code = String(vars.code).toUpperCase();
        const version = Number(vars.version);
        const args = { code, version };
        const fail = async (outcome: Outcome, message: string, assetIds: string[] = []) => {
          await logAccess(ctx, "resource:asset_file", args, assetIds, null, outcome);
          throw new Error(message);
        };

        const { data: v } = await ctx.db
          .from("asset_versions")
          .select("storage_path, mime_type, file_name, file_size, asset_id, assets!inner(code)")
          .eq("assets.code", code)
          .eq("version", version)
          .maybeSingle();
        if (!v) return fail("not_found", `${code} v${version} doesn't exist, or your role can't see it.`);
        if (v.file_size > MAX_FILE_BYTES) return fail("invalid", `${v.file_name} is ${Math.round(v.file_size / 1048576)} MB; files over 10 MB aren't sent to AI apps.`, [v.asset_id]);

        const { data: file, error } = await ctx.db.storage.from("asset-files").download(v.storage_path);
        if (error || !file) return fail("not_found", `No file is stored for ${code} v${version}.`, [v.asset_id]);

        await logAccess(ctx, "resource:asset_file", args, [v.asset_id], 1, "ok");
        if (v.mime_type === "text/html") return { contents: [{ uri: uri.href, mimeType: v.mime_type, text: await file.text() }] };
        const blob = Buffer.from(await file.arrayBuffer()).toString("base64");
        return { contents: [{ uri: uri.href, mimeType: v.mime_type, blob }] };
      },
    );
  }

  return server;
}
