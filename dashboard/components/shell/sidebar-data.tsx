import { io } from "next/cache";
import { reviewCount } from "@/lib/sms/pipeline";
import { Sidebar } from "./sidebar";

/** Sidebar with the waiting counts (review inbox; messages come in phase 6). */
export async function SidebarWithCounts() {
  await io(); // counts change with every request
  let review = 0;
  try {
    review = await reviewCount();
  } catch {
    // No database yet: show the sidebar without counts.
  }
  return <Sidebar counts={{ review }} />;
}
