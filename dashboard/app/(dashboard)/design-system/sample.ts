import { computeAllowance } from "@life/domain";

/** Sample data from life-app-ui (8 December 2026). Used only on /design-system. */
export const sampleAllowance = computeAllowance({
  today: "2026-12-08",
  spendableMinor: 1_200_000,
  dailySpend: {
    "2026-12-01": 30000,
    "2026-12-02": 25000,
    "2026-12-03": 165000,
    "2026-12-04": 20000,
    "2026-12-05": 30000,
    "2026-12-06": 160000,
    "2026-12-07": 30000,
  },
});

export const sampleCategories = [
  { name: "Food & groceries", minor: 156000, share: 34 },
  { name: "Eating out", minor: 110000, share: 24 },
  { name: "Transport", minor: 83000, share: 18 },
  { name: "Bills & internet", minor: 69000, share: 15 },
];

export const sampleMessages = [
  {
    name: "Sara Mansour",
    time: "10:24",
    subject: "Website for a dental clinic · 20–40k EGP",
    preview: "Hi Abdulla, I saw your portfolio and we need a booking site in Arabic and English…",
  },
  {
    name: "Omar Khaled",
    time: "Yesterday",
    subject: "Landing page for a property launch · 5,000 SAR",
    preview: "We are launching a compound in Riyadh next month and need a fast landing page…",
  },
];

export const sampleTasks = [
  { title: "Send Silver Screen homepage draft", meta: "Freelance · due 15:00" },
  { title: "Fix treasury balance report", meta: "Out Of The Box · overdue since Monday", overdue: true },
  { title: "Reply to Sara Mansour", meta: "Freelance · from portfolio" },
  { title: "Finish Big O section", meta: "Learning · 45 min" },
];
