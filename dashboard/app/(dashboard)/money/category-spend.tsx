"use client";

import { useState } from "react";
import { CategoryRow, Empty } from "@/components/ui";
import { Button } from "@/components/ui";

export type SpendRow = { key: string; name: string; amount: string; share: number; budget: boolean };

const TOP = 5;

/** Every category with what it took this month: the top five, then "Show more" for the rest. */
export function CategorySpendList({ rows }: { rows: SpendRow[] }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return <Empty>Nothing spent this month yet.</Empty>;
  const shown = all ? rows : rows.slice(0, TOP);
  return (
    <>
      {shown.map((r) => (
        <CategoryRow key={r.key} name={r.name} amount={r.amount} share={r.share} budget={r.budget} />
      ))}
      {rows.length > TOP && (
        <Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Show less" : `Show ${rows.length - TOP} more`}
        </Button>
      )}
    </>
  );
}
