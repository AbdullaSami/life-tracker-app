import { route } from "@/lib/api";

export const GET = route({ public: true }, {}, async () => ({ ok: true, version: "v1" }));
