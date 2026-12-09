import { io } from "next/cache";
import { reviewCount } from "@/lib/sms/pipeline";
import { messageCounts } from "@/lib/messages";
import { Sidebar } from "./sidebar";

/** Sidebar with the waiting counts: bank messages to review, new portfolio messages. */
export async function SidebarWithCounts() {
  await io(); // counts change with every request
  let review = 0;
  let messages = 0;
  try {
    [review, { new: messages }] = await Promise.all([reviewCount(), messageCounts()]);
  } catch {
    // No database yet: show the sidebar without counts.
  }
  return <Sidebar counts={{ review, messages }} />;
}
