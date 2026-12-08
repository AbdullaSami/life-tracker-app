import { Suspense } from "react";
import { io } from "next/cache";
import { PageHeader } from "@/components/ui";
import { listBanks } from "@/lib/banks";
import { listRules } from "@/lib/sms/rules";
import { listReviewInbox } from "@/lib/sms/pipeline";
import { RulesEditor } from "./rules-editor";

export const metadata = { title: "Parser rules" };

export default function ParserRulesPage({ searchParams }: PageProps<"/settings/parser-rules">) {
  return (
    <Suspense fallback={<PageHeader kicker="How bank messages become transactions" title="Parser rules" />}>
      <Rules searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

async function Rules({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await io();
  const [rules, banks, inbox] = await Promise.all([listRules(), listBanks(), listReviewInbox()]);
  const waitingByBank: Record<string, number> = {};
  for (const m of inbox.items) if (m.bankId) waitingByBank[m.bankId] = (waitingByBank[m.bankId] ?? 0) + 1;
  return (
    <RulesEditor
      rules={rules.items}
      banks={banks}
      waitingTotal={inbox.items.length}
      waitingByBank={waitingByBank}
      initialSample={one(sp.sample)}
      initialBankId={one(sp.bankId)}
    />
  );
}
