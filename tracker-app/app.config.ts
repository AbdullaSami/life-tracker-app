import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withEntitlementsPlist, type ConfigPlugin } from 'expo/config-plugins';

/**
 * APP_VARIANT=personal builds a copy you install on your own iPhone from Xcode with a free Apple ID
 * (no Apple Developer Program). Apple allows no push notifications there, so that is left out.
 * Free-account installs expire after 7 days: run `npm run ios:personal` again to renew.
 */

/** Drop entitlements a free Apple ID cannot sign, whichever plugin added them. */
const withoutPaidEntitlements: ConfigPlugin = (cfg) =>
  withEntitlementsPlist(cfg, (mod) => {
    for (const key of ['aps-environment', 'com.apple.developer.applesignin', 'com.apple.developer.associated-domains']) delete mod.modResults[key];
    return mod;
  });

export default ({ config }: ConfigContext): ExpoConfig => {
  if (process.env.APP_VARIANT !== 'personal') return config as ExpoConfig;
  const pluginName = (p: string | [] | [string] | [string, unknown]) => (Array.isArray(p) ? p[0] : p);
  return withoutPaidEntitlements({
    ...config,
    name: config.name ?? 'Life',
    slug: config.slug ?? 'life-tracker',
    ios: { ...config.ios, bundleIdentifier: process.env.PERSONAL_BUNDLE_ID ?? 'dev.abdullasami.life' },
    plugins: (config.plugins ?? []).filter((p) => pluginName(p) !== 'expo-notifications'),
    extra: { ...config.extra, personal: true },
  } as ExpoConfig);
};
