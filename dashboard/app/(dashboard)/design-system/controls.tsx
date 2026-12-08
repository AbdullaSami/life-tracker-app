"use client";

import { useState } from "react";
import { Chips, Field, Input, Segmented, Select, Switch, TaskRow, Textarea } from "@/components/ui";

export function ControlsDemo() {
  const [direction, setDirection] = useState<"out" | "in" | "transfer">("out");
  const [chips, setChips] = useState<string[]>(["food"]);
  const [on, setOn] = useState(true);
  const [done, setDone] = useState(false);
  return (
    <div className="stack stack-16">
      <Segmented
        label="Direction"
        value={direction}
        onChange={setDirection}
        options={[
          { value: "out", label: "Out" },
          { value: "in", label: "In" },
          { value: "transfer", label: "Transfer" },
        ]}
      />
      <Chips
        label="Category"
        value={chips}
        onChange={setChips}
        options={[
          { value: "food", label: "Food & groceries" },
          { value: "out", label: "Eating out" },
          { value: "transport", label: "Transport" },
        ]}
      />
      <div className="row-between">
        <span className="t-body">Bill reminders</span>
        <Switch label="Bill reminders" checked={on} onChange={setOn} />
      </div>
      <Field label="Search">{(id) => <Input id={id} search placeholder="Search transactions" />}</Field>
      <Field label="Account">
        {(id) => (
          <Select id={id} defaultValue="cib">
            <option value="cib">CIB •••• 4821</option>
            <option value="nbe">NBE •••• 1093</option>
          </Select>
        )}
      </Field>
      <Field label="Sample SMS">{(id) => <Textarea id={id} defaultValue="Your CIB card ending 4821 was charged EGP 250.00 at CARREFOUR" />}</Field>
      <TaskRow title="Tap the circle to complete" meta="Interactive" done={done} onToggle={setDone} />
    </div>
  );
}
