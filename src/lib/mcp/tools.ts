import { z } from "zod";
import { listAssetsWith, listNotificationsWith } from "@/lib/data/queries";
import { getAssetDetail } from "@/lib/data/detail";
import { CHANNELS, type Asset, type PermState, type Stage, roleName, stageLabel } from "@/lib/mock-data";
import type { McpContext } from "./auth";

/** A refusal or bad input the model should explain to the user, rather than a crash. */
export class ToolError extends Error {
  constructor(
    readonly outcome: "forbidden" | "invalid" | "not_found",
    message: string,
  ) {
    super(message);
  }
}

/** What a tool returns: the data for the model, and which assets it exposed (for the access log). */
export type ToolResult = { data: unknown; assetIds: string[]; count?: number };

export type ToolDef<S extends z.ZodRawShape = z.ZodRawShape> = {
  name: string;
  title: string;
  description: string;
  /** Permission the user needs for the tool to be listed at all; null = every connected user. */
  perm: string | null;
  input: S;
  run: (ctx: McpContext, args: z.infer<z.ZodObject<S>>) => Promise<ToolResult>;
};

const tool = <S extends z.ZodRawShape>(def: ToolDef<S>) => def as unknown as ToolDef;

/** Does the user hold this permission at all (allowed, or own/assigned only)? */
export const holds = (ctx: McpContext, perm: string | null) => perm === null || (ctx.user.perms[perm] ?? "off") !== ("off" satisfies PermState);

const OPEN_STAGES: Stage[] = ["submitted", "triage", "checklist", "revisions", "escalation", "principal"];
const ALL_STAGES = ["submitted", "triage", "checklist", "revisions", "escalation", "principal", "locked", "published", "expired", "withdrawn"] as const;
const PRODUCTS = ["Credit card", "Personal loan", "Mortgage prequal"] as const;
const code = z.string().regex(/^ast-\d+$/i, "An asset code like AST-2041").transform((s) => s.toUpperCase());

/** People's names, for assignees and comment authors (profiles are readable by any signed-in user). */
async function names(ctx: McpContext): Promise<Map<string, string>> {
  const { data } = await ctx.db.from("profiles").select("id, full_name");
  return new Map((data ?? []).map((p) => [p.id, p.full_name]));
}

/** How an asset appears in lists: enough to choose one and ask for its detail. */
function summary(a: Asset, who: Map<string, string>) {
  return {
    code: a.id,
    title: a.name,
    product: a.product,
    channel: a.channel,
    affiliate: a.affiliate,
    stage: stageLabel(a.stage),
    risk: a.risk,
    version: a.version,
    assignee: a.assigneeId ? (who.get(a.assigneeId) ?? null) : null,
    owner: who.get(a.ownerId) ?? null,
    due: a.dueISO ?? null,
    days_in_stage: Math.round((a.ageHours / 24) * 10) / 10,
    promo: a.promo,
  };
}

const ids = (assets: Asset[]) => assets.map((a) => a.dbId).filter((x): x is string => !!x);

export const TOOLS: ToolDef[] = [
  tool({
    name: "whoami",
    title: "Who am I",
    description: "The signed-in Clearpath user: name, roles, and what their roles allow.",
    perm: null,
    input: {},
    run: async (ctx) => ({
      data: {
        name: ctx.user.name,
        email: ctx.user.email,
        roles: ctx.user.roles.map(roleName),
        permissions: Object.fromEntries(
          Object.entries(ctx.user.perms)
            .filter(([, s]) => s !== "off")
            .map(([k, s]) => [k, s === "own" ? "own or assigned assets only" : "allowed"]),
        ),
        note: "This connection is read-only. Make changes in the Clearpath app.",
      },
      assetIds: [],
    }),
  }),

  tool({
    name: "list_queue",
    title: "Review queue",
    description:
      "Assets currently in review (not yet approved, published, expired or withdrawn) that the user can see, oldest-waiting first. Submitters and affiliates only see their own assets.",
    perm: "asset.view",
    input: {
      stage: z.array(z.enum(OPEN_STAGES as [Stage, ...Stage[]])).optional().describe("Only these stages"),
      risk: z.enum(["High", "Standard", "Low"]).optional(),
      assigned_to_me: z.boolean().optional(),
      product: z.enum(PRODUCTS).optional(),
      channel: z.enum(CHANNELS).optional(),
      overdue: z.boolean().optional().describe("Only assets past their due date"),
      limit: z.number().int().min(1).max(100).default(25),
    },
    run: async (ctx, a) => {
      const today = new Date().toISOString().slice(0, 10);
      const rows = (await listAssetsWith(ctx.db))
        .filter((x) => OPEN_STAGES.includes(x.stage))
        .filter((x) => !a.stage?.length || a.stage.includes(x.stage))
        .filter((x) => !a.risk || x.risk === a.risk)
        .filter((x) => !a.assigned_to_me || x.assigneeId === ctx.user.id)
        .filter((x) => !a.product || x.product === a.product)
        .filter((x) => !a.channel || x.channel === a.channel)
        .filter((x) => !a.overdue || (!!x.dueISO && x.dueISO < today))
        .sort((p, q) => q.ageHours - p.ageHours)
        .slice(0, a.limit);
      const who = await names(ctx);
      return { data: rows.map((r) => summary(r, who)), assetIds: ids(rows), count: rows.length };
    },
  }),

  tool({
    name: "search_library",
    title: "Search the asset library",
    description: "Search every asset the user can see, in any stage, by text (code, title, headline) and filters.",
    perm: "asset.view",
    input: {
      query: z.string().max(200).optional(),
      stage: z.enum(ALL_STAGES).optional(),
      product: z.enum(PRODUCTS).optional(),
      channel: z.enum(CHANNELS).optional(),
      promo_ending_before: z.string().date().optional().describe("YYYY-MM-DD: only promotions ending before this date"),
      limit: z.number().int().min(1).max(100).default(25),
    },
    run: async (ctx, a) => {
      const q = a.query?.trim().toLowerCase();
      const rows = (await listAssetsWith(ctx.db))
        .filter((x) => !q || [x.id, x.name, x.headline].some((f) => f?.toLowerCase().includes(q)))
        .filter((x) => !a.stage || x.stage === a.stage)
        .filter((x) => !a.product || x.product === a.product)
        .filter((x) => !a.channel || x.channel === a.channel)
        .filter((x) => !a.promo_ending_before || (!!x.promo && new Date(x.promo.end) < new Date(a.promo_ending_before)))
        .slice(0, a.limit);
      const who = await names(ctx);
      return { data: rows.map((r) => summary(r, who)), assetIds: ids(rows), count: rows.length };
    },
  }),

  tool({
    name: "get_asset",
    title: "Asset detail",
    description:
      "One asset in full: its current review (stage, checklist with results and notes, sign-offs), comments with replies and the area of the asset each points at, required disclosures, and version history. The checklist is for the current version. To read the creative itself, read the resource clearpath://assets/{code}/v{version}.",
    perm: "asset.view",
    input: { code, version: z.number().int().min(1).optional().describe("Comments and disclosures for this version; defaults to the current one") },
    run: async (ctx, a) => {
      const d = await getAssetDetail(a.code, false, ctx.db);
      if (!d) throw new ToolError("not_found", `${a.code} doesn't exist, or your role can't see it.`);
      const v = a.version ?? d.asset.version;
      if (!d.versions.some((x) => x.version === v)) throw new ToolError("invalid", `${a.code} has no v${v}. It has v1–v${d.asset.version}.`);
      const who = await names(ctx);
      const name = (id: string | null) => (id ? (who.get(id) ?? null) : null);
      return {
        data: {
          ...summary(d.asset, who),
          viewing_version: v,
          file: `clearpath://assets/${d.asset.id}/v${v}`,
          review: {
            escalation_reason: d.review.escalationReason,
            changes_requested: d.review.revisionNote ? { note: d.review.revisionNote, by: name(d.review.revisionBy) } : null,
            brand_approved_by: name(d.review.brandApprovedBy),
            final_signoff: d.review.finalSignoffBy ? { by: name(d.review.finalSignoffBy), at: d.review.finalSignoffAt } : null,
            ai_precheck: d.review.precheck,
          },
          checklist: d.checklist.flatMap((g) =>
            g.items.map((i) => ({
              regulation: g.regulation,
              code: i.code,
              title: i.title,
              guidance: i.guidance,
              blocker: i.blocker,
              result: i.result,
              note: i.note,
              completed_by: name(i.completedBy),
              ai: i.ai,
            })),
          ),
          comments: d.comments
            .filter((c) => c.version === v)
            .map((c) => ({
              number: c.pin,
              author: name(c.authorId),
              when: c.when,
              body: c.body,
              checklist_item: c.code,
              resolved: c.resolved,
              area: c.anchor,
              replies: c.replies.map((r) => ({ author: name(r.authorId), when: r.when, body: r.body })),
            })),
          disclosures: d.disclosuresByVersion[v] ?? [],
          versions: d.versions.map((x) => ({ version: x.version, date: x.date, by: name(x.byId), summary: x.summary, outcome: x.outcome })),
        },
        assetIds: d.asset.dbId ? [d.asset.dbId] : [],
        count: 1,
      };
    },
  }),

  tool({
    name: "list_versions",
    title: "Version history",
    description: "Every version of an asset: who submitted it, when, what changed, and how its review ended.",
    perm: "asset.view",
    input: { code },
    run: async (ctx, a) => {
      const d = await getAssetDetail(a.code, false, ctx.db);
      if (!d) throw new ToolError("not_found", `${a.code} doesn't exist, or your role can't see it.`);
      const who = await names(ctx);
      const rows = d.versions.map((x) => ({
        version: x.version,
        date: x.date,
        by: who.get(x.byId) ?? null,
        summary: x.summary,
        outcome: x.outcome,
        file_name: x.fileName,
        restored_from: x.restoredFrom,
        file: `clearpath://assets/${d.asset.id}/v${x.version}`,
      }));
      return { data: rows, assetIds: d.asset.dbId ? [d.asset.dbId] : [], count: rows.length };
    },
  }),

  tool({
    name: "get_audit_trail",
    title: "Audit trail",
    description:
      "System-written, append-only record of every change: who did what, with their roles at the time, newest first. For one asset, or across assets with filters.",
    perm: "audit.export",
    input: {
      code: code.optional(),
      action: z.string().max(80).optional().describe("e.g. review.stage, checklist.fail, comment.create"),
      since: z.string().datetime({ offset: true }).optional(),
      until: z.string().datetime({ offset: true }).optional(),
      limit: z.number().int().min(1).max(500).default(100),
    },
    run: async (ctx, a) => {
      let q = ctx.db
        .from("audit_events")
        .select("id, created_at, action, target, before, after, actor_roles, asset_id, profiles(full_name), assets(code), asset_versions(version)");
      if (a.code) {
        const { data: asset } = await ctx.db.from("assets").select("id").eq("code", a.code).maybeSingle();
        if (!asset) throw new ToolError("not_found", `${a.code} doesn't exist, or your role can't see it.`);
        q = q.eq("asset_id", asset.id);
      }
      if (a.action) q = q.eq("action", a.action);
      if (a.since) q = q.gte("created_at", a.since);
      if (a.until) q = q.lte("created_at", a.until);
      const { data, error } = await q.order("id", { ascending: false }).limit(a.limit);
      if (error) throw new Error(error.message);
      const rows = (data ?? []).map((e) => ({
        at: e.created_at,
        actor: e.profiles?.full_name ?? "System",
        actor_roles: e.actor_roles,
        action: e.action,
        target: e.target,
        asset: e.assets?.code ?? null,
        version: e.asset_versions?.version ?? null,
        before: e.before,
        after: e.after,
      }));
      return { data: rows, assetIds: [...new Set((data ?? []).map((e) => e.asset_id).filter((x): x is string => !!x))], count: rows.length };
    },
  }),

  tool({
    name: "list_notifications",
    title: "My notifications",
    description: "The user's recent notifications: assignments, mentions, escalations, changes requested, nudges, expiring promos.",
    perm: null,
    input: { unread_only: z.boolean().default(false), limit: z.number().int().min(1).max(50).default(20) },
    run: async (ctx, a) => {
      const rows = await listNotificationsWith(ctx.db, { unreadOnly: a.unread_only, limit: a.limit });
      const data = rows.map((n) => ({ kind: n.kind, text: n.text, asset: n.href?.split("/").pop() ?? null, read: n.read, at: n.createdAt }));
      return { data, assetIds: [], count: data.length };
    },
  }),
];
