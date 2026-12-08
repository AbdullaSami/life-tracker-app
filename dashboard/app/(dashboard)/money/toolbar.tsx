"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Category } from "@life/domain";
import { Input, Select } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";

/** Filters live in the URL so the page, the CSV export and a reload all agree. */
export function useSetParams() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("limit" in changes)) next.delete("limit");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
}

export function TransactionToolbar({ accounts, categories }: { accounts: AccountOption[]; categories: Category[] }) {
  const params = useSearchParams();
  const setParams = useSetParams();
  const [q, setQ] = useState(params.get("q") ?? "");

  useEffect(() => {
    if (q === (params.get("q") ?? "")) return;
    const id = setTimeout(() => setParams({ q: q || null }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="toolbar">
      <Input search placeholder="Search merchant or note" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      <Select aria-label="Account" value={params.get("accountId") ?? ""} onChange={(e) => setParams({ accountId: e.target.value || null })}>
        <option value="">All accounts</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </Select>
      <Select aria-label="Category" value={params.get("categoryId") ?? ""} onChange={(e) => setParams({ categoryId: e.target.value || null })}>
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <Select aria-label="Source" value={params.get("source") ?? ""} onChange={(e) => setParams({ source: e.target.value || null })}>
        <option value="">Any source</option>
        <option value="sms">SMS</option>
        <option value="manual">By hand</option>
        <option value="shortcut">Shortcut</option>
      </Select>
    </div>
  );
}

export function MonthSelect({ months, value }: { months: { value: string; label: string }[]; value: string }) {
  const setParams = useSetParams();
  return (
    <Select aria-label="Month" value={value} onChange={(e) => setParams({ month: e.target.value })} style={{ width: "auto" }}>
      {months.map((m) => (
        <option key={m.value} value={m.value}>
          {m.label}
        </option>
      ))}
    </Select>
  );
}

export function ShowMore({ limit }: { limit: number }) {
  const setParams = useSetParams();
  return (
    <div className="pager">
      <button type="button" className="btn btn--ghost" onClick={() => setParams({ limit: String(limit + 50) })}>
        Show more
      </button>
    </div>
  );
}
