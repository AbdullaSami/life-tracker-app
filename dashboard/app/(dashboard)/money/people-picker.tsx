"use client";

/** People you already have money with: one tap puts the name in, instead of typing it again. */
export function PeoplePicker({ names, onPick, label = "Pick someone you already have" }: { names: string[]; onPick: (name: string) => void; label?: string }) {
  if (!names.length) return null;
  return (
    <div className="stack stack-4">
      <span className="t-label muted">{label}</span>
      <div className="chips" role="group" aria-label={label}>
        {names.slice(0, 12).map((n) => (
          <button key={n} type="button" className="chip" onClick={() => onPick(n)}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
