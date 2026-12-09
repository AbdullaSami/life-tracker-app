import { describe, expect, it } from "vitest";
import { messageSentFrom, messageSubject, replyMailto } from "./messages";

const m = { email: "sara@example.com", company: "Smile", projectType: "Website & app", budget: "20–40k EGP", siteName: "Portfolio", page: "/contact" };

describe("message wording", () => {
  it("joins project type and budget, else falls back", () => {
    expect(messageSubject(m)).toBe("Website & app · 20–40k EGP");
    expect(messageSubject({ ...m, projectType: null, budget: null })).toBe("Smile");
    expect(messageSubject({ ...m, projectType: null, budget: null, company: null })).toBe("Message");
  });
  it("builds the reply link and the source", () => {
    expect(replyMailto(m)).toBe("mailto:sara@example.com?subject=Re%3A%20Website%20%26%20app");
    expect(messageSentFrom({ ...m, siteName: null, page: null })).toBe("portfolio");
    expect(messageSentFrom(m)).toBe("Portfolio /contact");
  });
});
