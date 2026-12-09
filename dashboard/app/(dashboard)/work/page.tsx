import { Suspense } from "react";
import { io } from "next/cache";
import { formatMonth, parseMonth } from "@life/domain";
import { PageHeader } from "@/components/ui";
import { listJobs, workMonth } from "@/lib/work";
import { WorkView } from "./work-client";

export const metadata = { title: "Work days" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function WorkPage({ searchParams }: PageProps<"/work">) {
  return (
    <Suspense fallback={<PageHeader title="Work days" />}>
      <Work searchParams={searchParams} />
    </Suspense>
  );
}

async function Work({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  await io(); // days up to today count as worked
  const [month, allJobs] = await Promise.all([workMonth(parseMonth(one(sp.month)) ?? undefined), listJobs(true)]);
  const jobParam = one(sp.job);
  const job = month.jobs.find((j) => j.job.id === jobParam) ?? month.jobs[0] ?? null;
  return (
    <>
      <WorkView month={month} jobId={job?.job.id ?? null} allJobs={allJobs} title={formatMonth(month.month)} />
    </>
  );
}
