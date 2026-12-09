import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { setWorkDay } from "@/lib/work";

/** { jobId, status: "worked" | "off" | "leave" | "holiday" | null, note? }. null clears the mark back to the schedule. */
export const PUT = route<typeof schemas.workDayInput, never, { date: string }>({ user: true }, { body: schemas.workDayInput }, ({ params, body }) => setWorkDay(params.date, body));
