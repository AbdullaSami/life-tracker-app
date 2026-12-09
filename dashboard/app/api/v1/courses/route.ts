import { route } from "@/lib/api";
import { listCourses } from "@/lib/learning";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listCourses(), nextCursor: null }));
