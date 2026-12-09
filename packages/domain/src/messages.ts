/** Wording shared by the web Messages page and the iOS app. */
type MessageLike = {
  email: string;
  company: string | null;
  projectType: string | null;
  budget: string | null;
  siteName: string | null;
  page: string | null;
};

/** "Website for a dental clinic · 20–40k EGP" */
export const messageSubject = (m: MessageLike): string => [m.projectType, m.budget].filter(Boolean).join(" · ") || (m.company ?? "Message");

/** mailto: link with "Re: <project type>" as the subject. */
export const replyMailto = (m: MessageLike): string => `mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.projectType ?? "your message"}`)}`;

/** "Portfolio /contact" */
export const messageSentFrom = (m: MessageLike): string => [m.siteName ?? "portfolio", m.page].filter(Boolean).join(" ");
