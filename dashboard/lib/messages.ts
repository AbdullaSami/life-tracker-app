import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import {
  fromLocalInput,
  monthStart,
  schemas as S,
  todayIn,
  type ContactInput,
  type ContactMessage,
  type ContactSite,
  type ContactSiteInput,
  type ContactSitePatch,
  type ConvertMessageInput,
  type MessageCounts,
  type MessagePatch,
  type MessageQuery,
  type Project,
  type Task,
} from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, HttpError, notFound } from "@/lib/api";
import { sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import { sendPush } from "@/lib/push";
import { hitRateLimit } from "@/lib/rate-limit";
import { createProject, createTask } from "@/lib/tasks";
import { verifyTurnstile } from "@/lib/turnstile";

/** Messages from the contact form on your portfolio sites. */

const m = schema.contactMessages;
const sites = schema.contactSites;
type Row = typeof m.$inferSelect;
type SiteRow = typeof sites.$inferSelect;

/** At most 5 messages an hour from one address. */
const RATE_LIMIT = { count: 5, windowMs: 60 * 60 * 1000 };

const toApi = (r: Row, siteName: string | null): ContactMessage => ({
  id: r.id,
  siteId: r.siteId,
  siteName,
  name: r.name,
  email: r.email,
  company: r.company,
  projectType: r.projectType,
  budget: r.budget,
  body: r.body,
  page: r.page,
  status: r.status,
  projectId: r.projectId,
  createdAt: r.createdAt.toISOString(),
});

async function startOfMonth(): Promise<Date> {
  const { timezone } = await getSettings();
  return new Date(fromLocalInput(`${monthStart(todayIn(timezone))}T00:00`, timezone));
}

// ---------- Inbox ----------
export async function listMessages(query: MessageQuery = {}): Promise<ContactMessage[]> {
  const q = S.messageQuery.parse(query);
  const db = await getDb();
  const where: SQL[] = [];
  if (q.view === "spam") where.push(eq(m.status, "spam"));
  else {
    where.push(inArray(m.status, ["new", "read", "replied"]));
    where.push(q.view === "projects" ? isNotNull(m.projectId) : isNull(m.projectId));
  }
  if (q.q?.trim()) {
    const like = `%${q.q.trim().replace(/[%_]/g, "\\$&")}%`;
    where.push(or(ilike(m.name, like), ilike(m.email, like), ilike(m.body, like), ilike(m.projectType, like), ilike(m.company, like))!);
  }
  const rows = await db
    .select({ message: m, siteName: sites.name })
    .from(m)
    .leftJoin(sites, eq(sites.id, m.siteId))
    .where(and(...where))
    .orderBy(desc(m.createdAt))
    .limit(200);
  return rows.map((r) => toApi(r.message, r.siteName));
}

export async function getMessage(id: string): Promise<ContactMessage> {
  const db = await getDb();
  const [r] = await db.select({ message: m, siteName: sites.name }).from(m).leftJoin(sites, eq(sites.id, m.siteId)).where(eq(m.id, id));
  if (!r) throw notFound("Message");
  return toApi(r.message, r.siteName);
}

export async function updateMessage(id: string, patch: MessagePatch): Promise<ContactMessage> {
  const data = S.messagePatch.parse(patch);
  const db = await getDb();
  const updated = await db.update(m).set({ status: data.status }).where(eq(m.id, id)).returning({ id: m.id });
  if (!updated.length) throw notFound("Message");
  return getMessage(id);
}

/** Opening a message marks it read (only a new one: replied stays replied). */
export async function markRead(id: string): Promise<void> {
  const db = await getDb();
  await db.update(m).set({ status: "read" }).where(and(eq(m.id, id), eq(m.status, "new")));
}

export async function messageCounts(): Promise<MessageCounts> {
  const db = await getDb();
  const since = await startOfMonth();
  const [r] = await db
    .select({
      new: sql<number>`count(*) filter (where ${m.status} = 'new')::int`,
      spam: sql<number>`count(*) filter (where ${m.status} = 'spam')::int`,
      spamThisMonth: sql<number>`count(*) filter (where ${m.status} = 'spam' and ${m.createdAt} >= ${since})::int`,
    })
    .from(m);
  return { new: r?.new ?? 0, spam: r?.spam ?? 0, spamThisMonth: r?.spamThisMonth ?? 0 };
}

/** Suggested project for "Turn into project": the project type, and "Reply to Sara" as the first task. */
export function convertDefaults(msg: Pick<ContactMessage, "name" | "projectType" | "company">): ConvertMessageInput {
  const first = msg.name.trim().split(/\s+/)[0] ?? msg.name;
  return {
    projectName: msg.projectType?.trim() || (msg.company ? `${msg.company} project` : `Project for ${msg.name}`),
    area: "freelance",
    firstTaskTitle: `Reply to ${first}`,
  };
}

/** Make a project and its first task (due today) from a message. */
export async function convertMessage(id: string, input?: Partial<ConvertMessageInput>): Promise<{ project: Project; task: Task }> {
  const msg = await getMessage(id);
  if (msg.projectId) throw badRequest("This message is already a project");
  const data = S.convertMessageInput.parse({ ...convertDefaults(msg), ...input });
  const { timezone } = await getSettings();
  const project = await createProject({ name: data.projectName, area: data.area });
  // Midnight = "due today" without a time
  const task = await createTask({
    projectId: project.id,
    title: data.firstTaskTitle,
    notes: `From ${msg.name} <${msg.email}>${msg.budget ? `, budget ${msg.budget}` : ""}`,
    dueAt: fromLocalInput(`${todayIn(timezone)}T00:00`, timezone),
    priority: "high",
  });
  const db = await getDb();
  await db
    .update(m)
    .set({ projectId: project.id, status: msg.status === "new" ? "read" : msg.status })
    .where(eq(m.id, id));
  return { project, task };
}

// ---------- Public contact form ----------
const hostOf = (origin: string | null): string | null => {
  if (!origin) return null;
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
};

/** The enabled site a browser Origin belongs to ("https://www.yourdomain.dev" -> yourdomain.dev). */
export async function siteForOrigin(origin: string | null): Promise<SiteRow | null> {
  const host = hostOf(origin);
  if (!host) return null;
  const db = await getDb();
  const enabled = await db.select().from(sites).where(eq(sites.enabled, true));
  return enabled.find((s) => host === s.domain || host.endsWith(`.${s.domain}`)) ?? null;
}

const linkCount = (text: string) => (text.match(/https?:\/\//gi) ?? []).length;

/**
 * POST /public/contact from a portfolio form. Checks, in order: the site is on the list, the
 * address has not sent 5 messages this hour, and the Turnstile token is genuine.
 * Honeypot hits and link-stuffed messages are kept as spam (no push).
 */
export async function submitContact(input: ContactInput, site: SiteRow, ip: string | null): Promise<{ ok: true }> {
  const data = S.contactInput.parse(input);
  const ipHash = ip ? sha256(`${env.ENCRYPTION_KEY()}:${ip}`) : null;
  if (ipHash && !(await hitRateLimit(`contact:${ipHash}`, RATE_LIMIT.count, RATE_LIMIT.windowMs))) {
    throw new HttpError(429, "rate_limited", "Too many messages from your connection. Try again in an hour.");
  }
  const check = await verifyTurnstile(data.turnstileToken, ip);
  if (check === "failed") throw new HttpError(403, "spam_check_failed", "The spam check failed. Reload the page and try again.");
  if (check === "unavailable") throw new HttpError(503, "spam_check_unavailable", "Could not run the spam check. Try again in a minute.");

  const spam = !!data.website?.trim() || linkCount(data.message) > 3;
  const db = await getDb();
  const [row] = await db
    .insert(m)
    .values({
      siteId: site.id,
      name: data.name,
      email: data.email,
      company: data.company || null,
      projectType: data.projectType || null,
      budget: data.budget || null,
      body: data.message,
      page: data.page || null,
      status: spam ? "spam" : "new",
      ipHash,
    })
    .returning();
  if (!spam) {
    await sendPush("messages", [
      { title: `New message from ${data.name} via ${site.name}`, body: [data.projectType, data.message].filter(Boolean).join(" · ").slice(0, 160), url: `/more/messages/${row!.id}` },
    ]);
  }
  return { ok: true };
}

// ---------- Contact sites (Settings) ----------
export async function listContactSites(): Promise<ContactSite[]> {
  const db = await getDb();
  const since = await startOfMonth();
  const [rows, counts] = await Promise.all([
    db.select().from(sites).orderBy(asc(sites.createdAt)),
    db
      .select({
        siteId: m.siteId,
        messages: sql<number>`count(*) filter (where ${m.status} <> 'spam')::int`,
        spam: sql<number>`count(*) filter (where ${m.status} = 'spam')::int`,
      })
      .from(m)
      .where(gte(m.createdAt, since))
      .groupBy(m.siteId),
  ]);
  return rows.map((r) => {
    const c = counts.find((x) => x.siteId === r.id);
    return { id: r.id, domain: r.domain, name: r.name, enabled: r.enabled, messagesThisMonth: c?.messages ?? 0, spamThisMonth: c?.spam ?? 0 };
  });
}

async function siteById(id: string): Promise<ContactSite> {
  const site = (await listContactSites()).find((s) => s.id === id);
  if (!site) throw notFound("Site");
  return site;
}

async function checkDomainFree(domain: string, exceptId?: string) {
  const db = await getDb();
  const [taken] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(and(eq(sites.domain, domain), exceptId ? ne(sites.id, exceptId) : undefined));
  if (taken) throw badRequest(`${domain} is already on the list`);
}

export async function createContactSite(input: ContactSiteInput): Promise<ContactSite> {
  const data = S.contactSiteInput.parse(input);
  const domain = data.domain.replace(/^www\./, "");
  await checkDomainFree(domain);
  const db = await getDb();
  const [row] = await db.insert(sites).values({ ...data, domain }).returning();
  return siteById(row!.id);
}

export async function updateContactSite(id: string, patch: ContactSitePatch): Promise<ContactSite> {
  const data = S.contactSitePatch.parse(patch);
  const values = { ...data, domain: data.domain?.replace(/^www\./, "") };
  if (values.domain) await checkDomainFree(values.domain, id);
  const db = await getDb();
  if (Object.values(values).some((v) => v !== undefined)) {
    const updated = await db.update(sites).set(values).where(eq(sites.id, id)).returning({ id: sites.id });
    if (!updated.length) throw notFound("Site");
  }
  return siteById(id);
}

/** Remove a site: its form stops working; its messages stay. */
export async function deleteContactSite(id: string): Promise<void> {
  const db = await getDb();
  const deleted = await db.delete(sites).where(eq(sites.id, id)).returning({ id: sites.id });
  if (!deleted.length) throw notFound("Site");
}

/** Overview / Home: how many new messages, and the latest few. */
export async function newMessagesSummary(limit = 2): Promise<{ count: number; latest: ContactMessage[] }> {
  const db = await getDb();
  const [counts, rows] = await Promise.all([
    messageCounts(),
    db.select({ message: m, siteName: sites.name }).from(m).leftJoin(sites, eq(sites.id, m.siteId)).where(eq(m.status, "new")).orderBy(desc(m.createdAt)).limit(limit),
  ]);
  return { count: counts.new, latest: rows.map((r) => toApi(r.message, r.siteName)) };
}
