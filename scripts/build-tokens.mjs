// Generates dashboard/app/styles/tokens.css from packages/ui/src/tokens.ts.
// Run with: npm run tokens (Node 22.6+ strips TypeScript types natively).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const t = await import(join(root, "packages/ui/src/tokens.ts"));

const colorBlock = (scheme) =>
  Object.entries(scheme)
    .map(([k, v]) => `  ${t.cssColorVar(k)}: ${v};`)
    .join("\n");

const fontStack = `"${t.fontFamily}", system-ui, -apple-system, sans-serif`;
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

const css = `/* GENERATED from packages/ui/src/tokens.ts by scripts/build-tokens.mjs. Do not edit by hand. */

:root {
${colorBlock(t.lightColors)}

${Object.entries(t.space).map(([k, v]) => `  --space-${k}: ${v}px;`).join("\n")}

${Object.entries(t.radius).map(([k, v]) => `  --radius-${k}: ${v}px;`).join("\n")}

  --font-stack: var(--font-plex, ${fontStack});
${Object.entries(t.text)
  .map(([k, v]) => `  --text-${kebab(k)}: ${v.weight} ${v.size}px/${v.lineHeight}px var(--font-stack);`)
  .join("\n")}
}

[data-theme="dark"] {
${colorBlock(t.darkColors)}
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
${colorBlock(t.darkColors).replace(/^/gm, "  ")}
  }
}
`;

const out = join(root, "dashboard/app/styles/tokens.css");
writeFileSync(out, css);
console.log(`Wrote ${out}`);
