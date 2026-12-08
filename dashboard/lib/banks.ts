import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { normalizeSender } from "@life/sms-parser";
import { schemas as S, type Bank, type BankInput, type BankPatch } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { env } from "@/lib/env";

type Row = typeof schema.banks.$inferSelect;

const toApi = (r: Row): Bank => ({
  id: r.id,
  name: r.name,
  logoUrl: r.logoUrl,
  color: r.color,
  smsSenders: r.smsSenders,
  createdAt: r.createdAt.toISOString(),
});

/** Sender names are stored normalised ("cib-eg" -> "CIBEG") so matching ignores case and punctuation. */
const cleanSenders = (senders: string[]) => [...new Set(senders.map(normalizeSender).filter(Boolean))];

export async function listBanks(): Promise<Bank[]> {
  const db = await getDb();
  return (await db.select().from(schema.banks).orderBy(asc(schema.banks.createdAt))).map(toApi);
}

export async function getBank(id: string): Promise<Bank> {
  const db = await getDb();
  const [row] = await db.select().from(schema.banks).where(eq(schema.banks.id, id));
  if (!row) throw notFound("Bank");
  return toApi(row);
}

export async function createBank(input: BankInput): Promise<Bank> {
  const data = S.bankInput.parse(input);
  const db = await getDb();
  const [row] = await db
    .insert(schema.banks)
    .values({ name: data.name, color: data.color ?? null, smsSenders: cleanSenders(data.smsSenders) })
    .returning();
  return toApi(row!);
}

export async function updateBank(id: string, patch: BankPatch): Promise<Bank> {
  const data = S.bankPatch.parse(patch);
  const db = await getDb();
  const values: Partial<typeof schema.banks.$inferInsert> = {};
  if (data.name !== undefined) values.name = data.name;
  if (data.color !== undefined) values.color = data.color;
  if (data.smsSenders !== undefined) values.smsSenders = cleanSenders(data.smsSenders);
  if (!Object.keys(values).length) return getBank(id);
  const [row] = await db.update(schema.banks).set(values).where(eq(schema.banks.id, id)).returning();
  if (!row) throw notFound("Bank");
  return toApi(row);
}

/** Delete a bank with no accounts (its parser rules go with it). */
export async function deleteBank(id: string): Promise<void> {
  const db = await getDb();
  const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.accounts).where(eq(schema.accounts.bankId, id));
  if ((used?.n ?? 0) > 0) throw badRequest("Move or archive this bank's accounts first");
  const deleted = await db.delete(schema.banks).where(eq(schema.banks.id, id)).returning({ id: schema.banks.id });
  if (!deleted.length) throw notFound("Bank");
}

const LOGO_TYPES = new Set(["image/png", "image/svg+xml", "image/jpeg", "image/webp"]);
const MAX_LOGO = 512 * 1024;
const MAX_INLINE_LOGO = 64 * 1024;

/**
 * Upload a bank logo. With BLOB_READ_WRITE_TOKEN it goes to Vercel Blob; without it (local
 * development) a small logo is stored inline as a data URL.
 */
export async function setBankLogo(id: string, file: File): Promise<Bank> {
  await getBank(id);
  if (!LOGO_TYPES.has(file.type)) throw badRequest("Upload a PNG, SVG, JPEG or WebP image");
  if (file.size > MAX_LOGO) throw badRequest("Logos must be under 512 KB");
  let url: string;
  if (env.BLOB_READ_WRITE_TOKEN()) {
    const { put } = await import("@vercel/blob");
    const ext = file.type === "image/svg+xml" ? "svg" : file.type.split("/")[1];
    const blob = await put(`logos/banks/${id}.${ext}`, file, { access: "public", addRandomSuffix: true, contentType: file.type });
    url = blob.url;
  } else {
    if (file.size > MAX_INLINE_LOGO) throw badRequest("Without Vercel Blob set up, logos must be under 64 KB");
    url = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
  }
  const db = await getDb();
  const [row] = await db.update(schema.banks).set({ logoUrl: url }).where(eq(schema.banks.id, id)).returning();
  return toApi(row!);
}

/** Bank whose SMS sender names include this sender. */
export async function bankForSender(sender: string): Promise<Bank | null> {
  const key = normalizeSender(sender);
  if (!key) return null;
  const banks = await listBanks();
  return banks.find((b) => b.smsSenders.includes(key)) ?? null;
}
