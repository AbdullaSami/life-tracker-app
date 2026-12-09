import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { apiKeyCaller } from "./auth";
import { createApiKey, listApiKeys, revokeApiKey } from "./api-keys";
import { exportAll } from "./export";
import { learningSummary, sendLearningNudge } from "./learning";
import { budgetAlertsFor, createAccount, createCategory, createTransaction, listRates, refreshRates, setBudget, setRate } from "./money";
import { getSettings, updateSettings } from "./settings";

// Wednesday 9 December 2026, 12:00 in Cairo
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));

/** Captures Expo pushes; answers the exchange rate service with 1 EGP = 0.02 USD (50 EGP per USD). */
const pushes: { title: string; body: string }[] = [];
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.includes("exp.host")) {
    const msgs = JSON.parse(String(init?.body)) as { title: string; body: string }[];
    pushes.push(...msgs.map((m) => ({ title: m.title, body: m.body })));
    return new Response(JSON.stringify({ data: msgs.map(() => ({ status: "ok" })) }));
  }
  if (url.includes("open.er-api.com")) return new Response(JSON.stringify({ rates: { USD: 0.02, EUR: 0.0185, SAR: 0.075, AED: 0.0735, GBP: 0.0158 } }));
  return new Response("not found", { status: 404 });
});
vi.stubGlobal("fetch", fetchMock);

let cash: string, groceries: string;
beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  await db.insert(schema.pushTokens).values({ token: "ExponentPushToken[test]", platform: "ios" });
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  groceries = (await createCategory({ name: "Groceries" })).id;
});
beforeEach(() => {
  pushes.length = 0;
});

describe("API keys", () => {
  it("shows the secret once, authenticates with it, and stops after revoke", async () => {
    const key = await createApiKey({ name: "Bank SMS Shortcut", scopes: ["ingest:sms"] });
    expect(key.secret).toMatch(/^lk_live_/);
    const req = () => new Request("http://x/api/v1/ingest/sms", { headers: { "x-api-key": key.secret } });
    expect(await apiKeyCaller(req())).toMatchObject({ kind: "apiKey", scopes: ["ingest:sms"] });
    const listed = await listApiKeys();
    expect(listed[0]).not.toHaveProperty("secret");
    expect(listed[0]!.lastUsedAt).not.toBeNull();
    await revokeApiKey(key.id);
    expect(await apiKeyCaller(req())).toBeNull();
  });
});

describe("settings", () => {
  it("changes one notification switch at a time", async () => {
    await updateSettings({ notifications: { money: false } });
    const s = await getSettings();
    expect(s.notifications.money).toBe(false);
    expect(s.notifications.reminders).toBe(true);
    await updateSettings({ notifications: { money: true } });
  });
});

describe("exchange rates", () => {
  it("refreshes daily but keeps a rate set by hand", async () => {
    await setRate("SAR", { rateToBase: 13.14 });
    expect(await refreshRates()).toMatchObject({ day: "2026-12-09" });
    const rates = await listRates();
    expect(rates.find((r) => r.currency === "USD")).toMatchObject({ rateToBase: 50, source: "open.er-api.com" });
    expect(rates.find((r) => r.currency === "SAR")).toMatchObject({ rateToBase: 13.14, source: "manual" });
    await expect(setRate("XYZ", { rateToBase: 1 })).rejects.toThrow();
  });
});

describe("budget alerts", () => {
  it("pushes when a spend crosses 80% and 100% of a budget, once each", async () => {
    await setBudget({ month: "2026-12-01", categoryId: groceries, amountMinor: 300_000 });
    const spend = async (amount: number) => {
      const tx = await createTransaction({ accountId: cash, direction: "out", amountMinor: amount, categoryId: groceries, merchant: "Seoudi" });
      await budgetAlertsFor(tx);
    };
    await spend(200_000);
    expect(pushes).toEqual([]);
    await spend(50_000); // 2,500 of 3,000
    expect(pushes.map((p) => p.title)).toEqual(["Groceries budget at 80%"]);
    await spend(20_000);
    expect(pushes).toHaveLength(1);
    await spend(40_000); // 3,100
    expect(pushes.at(-1)).toMatchObject({ title: "Groceries budget used up", body: "3,100 EGP of 3,000 EGP this month." });
  });

  it("respects the Budget alerts switch", async () => {
    await updateSettings({ notifications: { money: false } });
    const tx = await createTransaction({ accountId: cash, direction: "out", amountMinor: 900_000, categoryId: groceries });
    await budgetAlertsFor(tx);
    expect(pushes).toEqual([]);
    await updateSettings({ notifications: { money: true } });
  });
});

describe("learning nudge", () => {
  it("nudges while the week is under the goal", async () => {
    await addCourseInProgress();
    await sendLearningNudge();
    expect(pushes[0]).toMatchObject({ title: "1 h of 6 h this week", body: "Next: Master the Coding Interview, section 7 of 18. Log 30 minutes today?" });
    await updateSettings({ studyGoalMinutesPerWeek: 60 });
    pushes.length = 0;
    expect(await sendLearningNudge()).toEqual({ sent: 0 });
    expect((await learningSummary()).goalMinutesPerWeek).toBe(60);
  });
});

/** A course in progress with 1 h studied this week. */
async function addCourseInProgress() {
  const { getDb } = await import("@/db");
  const db = await getDb();
  const [c] = await db
    .insert(schema.courses)
    .values({ phase: 1, phaseName: "CS foundations", position: 1, title: "Master the Coding Interview", status: "in_progress", sectionsDone: 7, sectionsTotal: 18 })
    .returning();
  await db.insert(schema.studySessions).values({ courseId: c!.id, minutes: 60, studiedOn: "2026-12-08" });
}

describe("export", () => {
  it("has every table but no secrets", async () => {
    const data = await exportAll();
    expect(data.app).toBe("life-tracker");
    expect(data.transactions.length).toBeGreaterThan(0);
    expect(data.apiKeys[0]).not.toHaveProperty("hash");
    expect(data.accounts[0]).not.toHaveProperty("numberEncrypted");
    expect(JSON.stringify(data)).not.toContain("ExponentPushToken");
  });
});
