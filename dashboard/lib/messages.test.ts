import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { freshDb } from "@/test/db";
import { getDashboard } from "./dashboard";
import {
  convertMessage,
  createContactSite,
  listContactSites,
  listMessages,
  markRead,
  messageCounts,
  siteForOrigin,
  submitContact,
  updateContactSite,
  updateMessage,
} from "./messages";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-08T08:24:00Z")); // 10:24 in Cairo
process.env.TURNSTILE_SECRET_KEY = "test-secret";

// Turnstile: the token "bad" fails, everything else passes.
const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
  const token = (init?.body as FormData).get("response");
  return Response.json({ success: token !== "bad" });
});
vi.stubGlobal("fetch", fetchMock);

const form = { name: "Sara Mansour", email: "sara@example.com", company: "Smile Dental Clinics", projectType: "Website for a dental clinic", budget: "20–40k EGP", message: "We need a booking site in Arabic and English.", page: "/contact", turnstileToken: "ok" };

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  await createContactSite({ domain: "www.YourDomain.dev", name: "Portfolio" });
});

describe("public contact form", () => {
  it("accepts the listed site and its subdomains only", async () => {
    expect((await siteForOrigin("https://yourdomain.dev"))?.name).toBe("Portfolio");
    expect((await siteForOrigin("https://www.yourdomain.dev"))?.name).toBe("Portfolio");
    expect(await siteForOrigin("https://notyourdomain.dev")).toBeNull();
    expect(await siteForOrigin(null)).toBeNull();
  });

  it("stores a message as new, and a honeypot or link-stuffed one as spam", async () => {
    const site = (await siteForOrigin("https://yourdomain.dev"))!;
    await submitContact(form, site, "1.1.1.1");
    await submitContact({ ...form, name: "Bot", website: "http://spam.example" }, site, "2.2.2.2");
    await submitContact({ ...form, name: "Links", message: "http://a http://b http://c http://d" }, site, "3.3.3.3");
    const inbox = await listMessages();
    expect(inbox).toEqual([expect.objectContaining({ name: "Sara Mansour", status: "new", siteName: "Portfolio", company: "Smile Dental Clinics", page: "/contact" })]);
    expect((await listMessages({ view: "spam" })).map((x) => x.name).sort()).toEqual(["Bot", "Links"]);
    expect(await messageCounts()).toEqual({ new: 1, spam: 2, spamThisMonth: 2 });
    expect((await listContactSites())[0]).toMatchObject({ domain: "yourdomain.dev", messagesThisMonth: 1, spamThisMonth: 2 });
  });

  it("refuses a failed spam check", async () => {
    const site = (await siteForOrigin("https://yourdomain.dev"))!;
    await expect(submitContact({ ...form, turnstileToken: "bad" }, site, "4.4.4.4")).rejects.toThrow("spam check failed");
  });

  it("allows 5 messages an hour from one address", async () => {
    const site = (await siteForOrigin("https://yourdomain.dev"))!;
    const other = { ...form, email: "repeat@example.com", projectType: "Other", company: undefined, message: "Hello" };
    for (let i = 0; i < 5; i++) await submitContact({ ...other, name: `Repeat ${i}` }, site, "9.9.9.9");
    await expect(submitContact(other, site, "9.9.9.9")).rejects.toThrow("Too many messages");
    vi.setSystemTime(new Date("2026-12-08T09:30:00Z"));
    await expect(submitContact({ ...other, name: "Next hour" }, site, "9.9.9.9")).resolves.toEqual({ ok: true });
  });

  it("stops a disabled site", async () => {
    const [site] = await listContactSites();
    await updateContactSite(site!.id, { enabled: false });
    expect(await siteForOrigin("https://yourdomain.dev")).toBeNull();
    await updateContactSite(site!.id, { enabled: true });
  });
});

describe("inbox", () => {
  it("searches, marks read and shows new messages on the Overview", async () => {
    const [sara] = await listMessages({ q: "dental" });
    expect(sara?.name).toBe("Sara Mansour");
    expect((await getDashboard()).newMessages.count).toBe(7);
    await markRead(sara!.id);
    expect((await listMessages({ q: "dental" }))[0]!.status).toBe("read");
  });

  it("turns a message into a project with a first task due today", async () => {
    const [sara] = await listMessages({ q: "Sara" });
    const { project, task } = await convertMessage(sara!.id);
    expect(project).toMatchObject({ name: "Website for a dental clinic", area: "freelance" });
    expect(task).toMatchObject({ title: "Reply to Sara", projectId: project.id, priority: "high", dueAt: "2026-12-07T22:00:00.000Z" });
    expect((await listMessages({ view: "projects" })).map((x) => x.id)).toEqual([sara!.id]);
    expect((await listMessages({ q: "Sara" })).length).toBe(0); // out of the inbox
    await expect(convertMessage(sara!.id)).rejects.toThrow("already a project");
  });

  it("moves a message to spam and back", async () => {
    const [one] = await listMessages();
    await updateMessage(one!.id, { status: "spam" });
    expect((await listMessages({ view: "spam" })).some((x) => x.id === one!.id)).toBe(true);
    await updateMessage(one!.id, { status: "read" });
    const db = await getDb();
    const [row] = await db.select().from(schema.contactMessages).where(eq(schema.contactMessages.id, one!.id));
    expect(row!.status).toBe("read");
  });
});
