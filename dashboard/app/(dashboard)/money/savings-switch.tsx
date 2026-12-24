"use client";

import { Switch } from "@/components/ui";

/** Whether money moving into (or out of) a savings account counts toward "Saved". */
export function SavingsSwitch({ move, checked, onChange }: { move: "in" | "out"; checked: boolean; onChange: (checked: boolean) => void }) {
  const label = move === "in" ? "Counts as savings" : "Comes out of savings";
  return (
    <label className="row-between">
      <span className="stack stack-2">
        <span>{label}</span>
        <span className="t-label muted">
          {move === "in" ? "Turn off when this money is only passing through the savings account" : "Turn off when this is money you didn't count as saved"}
        </span>
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </label>
  );
}

/** A cash withdrawal taken at another bank's ATM: the 5 EGP fee is saved with it as a Bank fees expense. */
export function AtmFeeSwitch({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const label = "Another bank's ATM";
  return (
    <label className="row-between">
      <span className="stack stack-2">
        <span>{label}</span>
        <span className="t-label muted">Adds the 5 EGP bank fee from the same account, under Bank fees</span>
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </label>
  );
}
