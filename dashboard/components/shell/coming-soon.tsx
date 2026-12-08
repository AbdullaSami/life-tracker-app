import { Empty, PageHeader, Panel } from "@/components/ui";

/** Placeholder for pages built in later phases. */
export function ComingSoon({ title, phase, what }: { title: string; phase: number; what: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Panel>
        <Empty>
          {what}
          <br />
          Built in phase {phase}.
        </Empty>
      </Panel>
    </>
  );
}
