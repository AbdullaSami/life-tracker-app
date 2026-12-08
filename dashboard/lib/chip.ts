/** Short label for a bank's logo chip: the name if short ("CIB"), else its SMS sender ("NBE"), else initials. */
export function bankChip(name: string, senders: string[] = []): string {
  if (name.length <= 4) return name;
  const sender = senders.find((s) => s.length <= 4);
  if (sender) return sender;
  return name
    .split(/\s+/)
    .filter((w) => !/^(of|the|and|bank)$/i.test(w))
    .map((w) => w[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();
}
