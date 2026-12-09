import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { exportAll } from "@/lib/export";

/** Download everything as JSON (Settings > Export all data). */
export const GET = route({ user: true, scopes: ["read"] }, {}, async () => {
  const data = await exportAll();
  const day = data.exportedAt.slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="life-tracker-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
