import { Suspense } from "react";
import { io } from "next/cache";
import { Button, PageHeader } from "@/components/ui";
import { accountOptions, listCategories, moneyContext } from "@/lib/money";
import { listReviewInbox } from "@/lib/sms/pipeline";
import { ReviewInbox } from "./review-inbox";

export const metadata = { title: "Review inbox" };

export default function ReviewInboxPage({ searchParams }: PageProps<"/review-inbox">) {
  return (
    <>
      <PageHeader kicker="Bank messages no rule could read" title="Review inbox" actions={<Button href="/settings/parser-rules">Parser rules</Button>} />
      <Suspense fallback={<div className="panel" aria-busy="true" style={{ minHeight: 240 }} />}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await io();
  const [inbox, accounts, categories, ctx] = await Promise.all([listReviewInbox(), accountOptions(), listCategories(), moneyContext()]);
  const selected = typeof sp.id === "string" ? sp.id : undefined;
  return <ReviewInbox items={inbox.items} selectedId={selected} accounts={accounts.filter((a) => !a.archived)} categories={categories} timezone={ctx.timezone} />;
}
