import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { todayIn } from "@life/domain";
import { PageHeader } from "@/components/ui";
import { listCollections, listMilestones } from "@/lib/collections";
import { accountOptions, listTransactions } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { getProject, listTasks } from "@/lib/tasks";
import { ProjectView } from "./project-client";

export const metadata = { title: "Project" };

export default function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  return (
    <Suspense fallback={<PageHeader title="Project" />}>
      <Project params={params} />
    </Suspense>
  );
}

async function Project({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await io(); // dates are worded against today
  const project = await getProject(id);
  if (!project) notFound();
  const [milestones, collections, tasks, accounts, expenses, settings] = await Promise.all([
    listMilestones(id),
    listCollections({ projectId: id }),
    listTasks({ project: id, doneDays: 30 }),
    accountOptions(),
    listTransactions({ projectId: id, direction: "out", limit: 20 }),
    getSettings(),
  ]);
  return (
    <ProjectView
      project={project}
      milestones={milestones}
      collections={collections}
      tasks={tasks}
      accounts={accounts.filter((a) => !a.archived)}
      expenses={expenses.items}
      today={todayIn(settings.timezone)}
      tz={settings.timezone}
      invoiceName={settings.invoiceName}
      invoiceDetails={settings.invoiceDetails}
      invoicePaymentLink={settings.invoicePaymentLink}
    />
  );
}
