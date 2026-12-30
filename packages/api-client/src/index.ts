/**
 * Typed client for the Life app REST API (/api/v1).
 * Used by the iOS app. Every method returns the response types from @life/domain.
 */
import type * as T from "@life/domain";

export interface ApiClientOptions {
  /** e.g. https://life.yourdomain.dev */
  baseUrl: string;
  /** Returns a Clerk session token (iOS app) or null. */
  getToken?: () => Promise<string | null>;
  /** API key for Apple Shortcuts or scripts. Used when getToken is absent or returns null. */
  apiKey?: string;
  fetch?: typeof fetch;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

function queryString(q?: Query): string {
  if (!q) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function createApiClient(opts: ApiClientOptions) {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, "") + "/api/v1";

  async function request<R>(method: string, path: string, body?: unknown, query?: Query): Promise<R> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const token = opts.getToken ? await opts.getToken() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    else if (opts.apiKey) headers["X-Api-Key"] = opts.apiKey;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const res = await doFetch(`${base}${path}${queryString(query)}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 204) return undefined as R;
    const json = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const err = (json as T.ApiError | null)?.error;
      throw new ApiError(res.status, err?.code ?? "http_error", err?.message ?? res.statusText, err?.issues);
    }
    return json as R;
  }

  const get = <R>(path: string, query?: Query) => request<R>("GET", path, undefined, query);
  const post = <R>(path: string, body?: unknown) => request<R>("POST", path, body ?? {});
  const patch = <R>(path: string, body: unknown) => request<R>("PATCH", path, body);
  const del = (path: string) => request<void>("DELETE", path);

  const crud = <Item, Input, Patch = Partial<Input>>(path: string) => ({
    list: (query?: Query) => get<T.List<Item>>(path, query),
    get: (id: string) => get<Item>(`${path}/${id}`),
    create: (input: Input) => post<Item>(path, input),
    update: (id: string, input: Patch) => patch<Item>(`${path}/${id}`, input),
    remove: (id: string) => del(`${path}/${id}`),
  });

  return {
    request,
    dashboard: () => get<T.Dashboard>("/dashboard"),

    transactions: {
      ...crud<T.Transaction, T.TransactionInput, T.TransactionPatch>("/transactions"),
      list: (query?: T.TransactionQuery) => get<T.List<T.Transaction>>("/transactions", query as Query),
      /** Dictated cash expense: { amount: "65", note } */
      quick: (input: T.QuickExpenseInput) => post<T.Transaction>("/transactions/quick", input),
      /** Expenses an income can settle: the ones not fully paid back yet, newest first, plus `include`. */
      settleable: (include?: string) => get<T.List<T.Transaction>>("/transactions/settleable", include ? { include } : undefined),
      /** Before saving: saved transactions that look like the same money as this one (reads only). */
      checkDuplicates: (check: T.DuplicateCheck) => post<T.List<T.Transaction>>("/transactions/duplicates/check", check),
      /** Pairs of saved transactions that look like the same money (last 60 days). */
      duplicates: () => get<T.List<T.DuplicatePair>>("/transactions/duplicates"),
      /** "Not a duplicate": stop flagging this pair. */
      dismissDuplicate: (input: T.DuplicateDismiss) => request<void>("POST", "/transactions/duplicates/dismiss", input),
      /** Every add, edit, delete and restore of a transaction, newest first. */
      history: (id: string) => get<T.List<T.TransactionChange>>(`/transactions/${id}/history`),
      /** Deleted in the last 30 days and not restored. Undo the change to restore one. */
      deleted: () => get<T.List<T.TransactionChange>>("/transactions/deleted"),
      /** Undo one change: reverts an edit, deletes an add, restores a delete. */
      undo: (changeId: string) => post<T.UndoResult>(`/transactions/changes/${changeId}/undo`),
    },
    /** Owed to me: expenses you paid for someone else and what is still owed. Keyed by the expense's id. */
    owed: {
      list: () => get<T.OwedOverview>("/owed"),
      get: (expenseId: string) => get<T.OwedItem>(`/owed/${expenseId}`),
      /** Who owes you for this expense, and how much of it. */
      set: (expenseId: string, input: T.OwedInput) => request<T.OwedItem>("PUT", `/owed/${expenseId}`, input),
      /** Split the bill between people, you included: each other person's name and share. */
      split: (expenseId: string, input: T.SplitInput) => request<T.OwedItem>("PUT", `/owed/${expenseId}/split`, input),
      /** Settled outside the app or forgiven, or open again (closed: null). */
      close: (expenseId: string, input: T.OwedClose) => patch<T.OwedItem>(`/owed/${expenseId}`, input),
      /** Money someone gave back: income into an account, pointed at the expense ({ settle } marks the rest settled). */
      payBack: (expenseId: string, input: T.OwedPaybackInput) => request<T.OwedItem>("POST", `/owed/${expenseId}/payback`, input),
      /** Money already recorded that could be what came back for this expense. */
      linkCandidates: (expenseId: string) => get<T.Transaction[]>(`/owed/${expenseId}/link`),
      /** Money already recorded paid back (part of) this expense: no new money is recorded. */
      link: (expenseId: string, input: T.OwedLinkInput) => request<T.OwedItem>("POST", `/owed/${expenseId}/link`, input),
      /** That money did not pay this expense back: it stays recorded. */
      unlink: (expenseId: string, transactionId: string) => request<T.OwedItem>("DELETE", `/owed/${expenseId}/link/${transactionId}`),
      /** Nobody owes you for it after all. */
      remove: (expenseId: string) => request<{ ok: true }>("DELETE", `/owed/${expenseId}`),
    },
    /** I owe: money you borrowed and what you paid back (never income, spending or saved). */
    debts: {
      list: () => get<T.DebtOverview>("/debts"),
      get: (id: string) => get<T.Debt>(`/debts/${id}`),
      /** You borrowed money: from whom, how much and into which account. */
      create: (input: T.DebtInput) => request<T.Debt>("POST", "/debts", input),
      /** Rename, change the note, settle or forgive by hand, or open again (closed: null). */
      update: (id: string, input: T.DebtPatch) => patch<T.Debt>(`/debts/${id}`, input),
      /** More money borrowed on this loan. */
      borrow: (id: string, input: T.DebtMoveInput) => request<T.Debt>("POST", `/debts/${id}/borrow`, input),
      /** You paid back (part of) it. */
      repay: (id: string, input: T.DebtMoveInput) => request<T.Debt>("POST", `/debts/${id}/repay`, input),
      /** Money already recorded that could be a repayment on this loan. */
      linkCandidates: (id: string) => get<T.Transaction[]>(`/debts/${id}/link`),
      /** Money already recorded paid back (part of) this loan: no new money is recorded. */
      link: (id: string, input: T.DebtLinkInput) => request<T.Debt>("POST", `/debts/${id}/link`, input),
      /** That money did not pay back this loan: it stays recorded, as an ordinary expense again. */
      unlink: (id: string, transactionId: string) => request<T.Debt>("DELETE", `/debts/${id}/link/${transactionId}`),
      /** Recorded by mistake: removes the loan and the money it recorded. */
      remove: (id: string) => request<{ ok: true }>("DELETE", `/debts/${id}`),
    },
    accounts: {
      ...crud<T.Account, T.AccountInput, T.AccountPatch>("/accounts"),
      /** Deletes an unused account, archives one with transactions */
      remove: (id: string) => request<{ archived: boolean }>("DELETE", `/accounts/${id}`),
      /** Cash check: the difference between the balance and what you counted, with likely causes (reads only). */
      checkReconcile: (id: string, input: T.ReconcileCheckInput) => post<T.ReconcileCheck>(`/accounts/${id}/reconcile/check`, input),
      /** Record a balance adjustment so the balance equals what you counted. */
      reconcile: (id: string, input: T.ReconcileInput) => post<T.ReconcileResult>(`/accounts/${id}/reconcile`, input),
    },
    categories: {
      ...crud<T.Category, T.CategoryInput, T.CategoryPatch>("/categories"),
      remove: (id: string) => request<{ archived: boolean }>("DELETE", `/categories/${id}`),
    },
    budgets: {
      /** Budgets in force for a month ("2026-12") */
      list: (month?: string) => get<T.List<T.Budget>>("/budgets", { month }),
      /** Set from that month onward; 0 removes it */
      set: (input: T.BudgetInput) => post<T.Budget>("/budgets", input),
      remove: (id: string) => del(`/budgets/${id}`),
    },
    savingsGoals: crud<T.SavingsGoal, T.SavingsGoalInput, T.SavingsGoalPatch>("/savings-goals"),
    /** Monthly report; month "2026-12", default this month */
    moneySummary: (month?: string) => get<T.MoneySummary>("/money/summary", { month }),
    safeToSpend: () => get<T.SafeToSpend>("/money/safe-to-spend"),

    subscriptions: {
      ...crud<T.Subscription, T.SubscriptionInput, T.SubscriptionPatch>("/subscriptions"),
      list: (query?: T.SubscriptionQuery) => get<T.List<T.Subscription>>("/subscriptions", query as Query),
      /** Mark the current due date paid; the item moves to its next due date */
      markPaid: (id: string, input: T.MarkPaidInput = {}) => post<T.SubscriptionPayment>(`/subscriptions/${id}/paid`, input),
      /** Payment history, newest first */
      payments: (id: string) => get<T.List<T.SubscriptionPayment>>(`/subscriptions/${id}/payments`),
      /** Undo the latest payment; returns the item back on the due date it covered */
      undoPayment: (id: string, paymentId: string) => request<T.Subscription>("DELETE", `/subscriptions/${id}/payments/${paymentId}`),
      /** Monthly and yearly cost, due dates in the next `days` days, payments this month */
      upcoming: (days = 30) => get<T.SubscriptionsOverview>("/subscriptions/upcoming", { days }),
    },

    reviewInbox: {
      list: (query?: Query) => get<T.List<T.SmsMessage>>("/review-inbox", query),
      resolve: (id: string, action: T.ReviewAction) => post<T.SmsMessage>(`/review-inbox/${id}`, action),
    },
    ingestSms: (input: T.SmsIngestInput) => post<T.SmsIngestResult>("/ingest/sms", input),

    banks: crud<T.Bank, T.BankInput, T.BankPatch>("/banks"),
    parserRules: {
      ...crud<T.ParserRule, T.ParserRuleInput, T.ParserRulePatch>("/parser-rules"),
      /** Run the rules again over messages waiting in the review inbox */
      reparse: () => post<{ checked: number; parsed: number; ignored: number; waiting: number }>("/parser-rules/reparse"),
    },

    messages: {
      /** view: inbox (default), projects or spam; q searches name, email, company and text */
      list: (query?: T.MessageQuery) => get<T.List<T.ContactMessage>>("/messages", query as Query),
      counts: () => get<T.MessageCounts>("/messages/counts"),
      get: (id: string) => get<T.ContactMessage>(`/messages/${id}`),
      update: (id: string, input: T.MessagePatch) => patch<T.ContactMessage>(`/messages/${id}`, input),
      /** Every field optional: defaults to the project type and "Reply to <first name>" */
      convert: (id: string, input: Partial<T.ConvertMessageInput> = {}) => post<{ project: T.Project; task: T.Task }>(`/messages/${id}/convert`, input),
    },
    contactSites: crud<T.ContactSite, T.ContactSiteInput, T.ContactSitePatch>("/contact-sites"),

    projects: {
      ...crud<T.Project, T.ProjectInput, T.ProjectPatch>("/projects"),
      milestones: (projectId: string) => get<T.List<T.Milestone>>(`/projects/${projectId}/milestones`),
      addMilestone: (projectId: string, input: T.MilestoneInput) => post<T.Milestone>(`/projects/${projectId}/milestones`, input),
      /** Turn on the client's read-only link, or replace it. The project comes back with shareToken: the link is <site>/p/<shareToken>, the invoice <site>/p/<shareToken>/invoice */
      share: (projectId: string) => post<T.Project>(`/projects/${projectId}/share`),
      /** Turn the link off */
      unshare: (projectId: string) => del(`/projects/${projectId}/share`),
      collections: (projectId: string) => get<T.List<T.Collection>>(`/projects/${projectId}/collections`),
      addCollection: (projectId: string, input: T.CollectionInput) => post<T.Collection>(`/projects/${projectId}/collections`, input),
      /** Your drag and drop order of the project's tasks, milestones or payments; ids left out keep their places */
      reorder: (projectId: string, input: T.ProjectOrderInput) => post<{ kind: T.ProjectOrderKind; ids: string[] }>(`/projects/${projectId}/order`, input),
    },
    milestones: {
      update: (id: string, input: T.MilestonePatch) => patch<T.Milestone>(`/milestones/${id}`, input),
      remove: (id: string) => del(`/milestones/${id}`),
    },
    collections: {
      /** open: only the payments still to collect, across projects */
      list: (open = false) => get<T.List<T.Collection>>("/collections", open ? { open: "1" } : undefined),
      update: (id: string, input: T.CollectionPatch) => patch<T.Collection>(`/collections/${id}`, input),
      remove: (id: string) => del(`/collections/${id}`),
      /** The money arrived: income in the chosen account, or link an existing transaction */
      collect: (id: string, input: T.CollectInput = {}) => post<{ collection: T.Collection; transaction: T.Transaction | null }>(`/collections/${id}/collect`, input),
    },
    agent: {
      /** For an agent that plans your days */
      /** Create a project with its milestones and payments (amounts in pounds); the same name adds to that project */
      createProject: (input: T.AgentProjectInput) => post<{ project: T.Project; created: boolean; milestones: unknown[]; payments: unknown[] }>("/agent/projects", input),
      /** Add milestones and payments to an existing project */
      addPlan: (projectId: string, input: T.AgentPlanInput) => post<{ milestones: unknown[]; payments: unknown[] }>(`/agent/projects/${projectId}/plan`, input),
      addTasks: (input: T.AgentTasksInput) => post<{ created: T.Task[]; skipped: { title: string; reason: string }[] }>("/agent/tasks", input),
    },
    tasks: {
      ...crud<T.Task, T.TaskInput, T.TaskPatch>("/tasks"),
      /** Open tasks plus those done in the last doneDays (7) days; project for one project */
      list: (query?: T.TaskQuery) => get<T.List<T.Task>>("/tasks", query as Query),
    },

    courses: {
      list: () => get<T.List<T.Course>>("/courses"),
      get: (id: string) => get<T.Course>(`/courses/${id}`),
      create: (input: T.CourseInput) => post<T.Course>("/courses", input),
      update: (id: string, input: T.CoursePatch) => patch<T.Course>(`/courses/${id}`, input),
      /** Its study sessions go with it */
      remove: (id: string) => del(`/courses/${id}`),
      /** Courses done, time this week against the goal, hours left, the course you are on */
      summary: () => get<T.LearningSummary>("/courses/summary"),
    },
    phases: {
      list: () => get<T.List<T.Phase>>("/phases"),
      /** Without a number it takes the next one */
      create: (input: T.PhaseInput) => post<T.Phase>("/phases", input),
      rename: (phase: number, input: T.PhasePatch) => patch<T.Phase>(`/phases/${phase}`, input),
      /** Deletes its courses too */
      remove: (phase: number) => del(`/phases/${phase}`),
    },
    studySessions: {
      list: (query?: T.StudySessionQuery) => get<T.List<T.StudySession>>("/study-sessions", query as Query),
      /** studiedOn defaults to today; a course not started moves to in progress */
      log: (input: T.StudySessionInput) => post<T.StudySession>("/study-sessions", input),
      update: (id: string, input: T.StudySessionPatch) => patch<T.StudySession>(`/study-sessions/${id}`, input),
      remove: (id: string) => del(`/study-sessions/${id}`),
    },

    jobs: {
      list: (all = false) => get<T.List<T.Job>>("/jobs", all ? { all: "true" } : undefined),
      create: (input: T.JobInput) => post<T.Job>("/jobs", input),
      update: (id: string, input: T.JobPatch) => patch<T.Job>(`/jobs/${id}`, input),
    },
    work: {
      /** month "2026-12", default this month */
      month: (month?: string) => get<T.WorkMonth>("/work/summary", { month }),
      /** Mark a day; status null clears it back to the job's schedule */
      setDay: (date: string, input: T.WorkDayInput) => request<T.WorkDay | undefined>("PUT", `/work-days/${date}`, input),
    },

    reminders: {
      ...crud<T.Reminder, T.ReminderInput, T.ReminderPatch>("/reminders"),
      list: (query?: T.ReminderQuery) => get<T.List<T.Reminder>>("/reminders", query as Query),
      /** Bill and trial alerts made from Subscriptions and bills, next 60 days */
      automatic: () => get<T.List<T.AutoReminder>>("/reminders/automatic"),
    },
    pushTokens: {
      register: (input: T.PushTokenInput) => post<{ ok: true }>("/push-tokens", input),
      unregister: (token: string) => del(`/push-tokens/${encodeURIComponent(token)}`),
      /** VAPID public key for web push (the web app); null when the server has none */
      webKey: () => get<{ publicKey: string | null }>("/push-tokens/web-key"),
    },

    apiKeys: {
      list: () => get<T.List<T.ApiKey>>("/api-keys"),
      /** The secret is in this response only */
      create: (input: T.ApiKeyInput) => post<T.ApiKeyCreated>("/api-keys", input),
      revoke: (id: string) => del(`/api-keys/${id}`),
    },
    exchangeRates: {
      /** Latest rate to EGP per currency; rateToBase null when none was stored yet */
      list: () => get<T.List<T.ExchangeRate | { currency: T.ExchangeRate["currency"]; rateToBase: null; day: null; source: null }>>("/exchange-rates"),
      refresh: () => post<{ updated: number; day: string }>("/exchange-rates/refresh"),
      set: (currency: string, input: T.ExchangeRateInput) => request<T.ExchangeRate>("PUT", `/exchange-rates/${currency}`, input),
    },
    statements: {
      /** A link (valid for a few minutes, no sign-in needed) to the statement file; open it in the browser to save or share */
      link: (query: T.StatementQuery) => post<T.StatementLink>("/statements/link", query),
    },
    /** Everything as one JSON document */
    exportAll: () => get<Record<string, unknown>>("/export"),
    settings: {
      get: () => get<T.Settings>("/settings"),
      update: (input: T.SettingsPatch) => patch<T.Settings>("/settings", input),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
