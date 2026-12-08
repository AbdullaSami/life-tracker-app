import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { getSettings, updateSettings } from "@/lib/settings";

export const GET = route({ user: true, scopes: ["read"] }, {}, () => getSettings());

export const PATCH = route({ user: true }, { body: schemas.settingsPatch }, ({ body }) => updateSettings(body));
