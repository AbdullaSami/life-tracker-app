import Constants from 'expo-constants';

/**
 * The personal build (APP_VARIANT=personal), signed in Xcode with a free Apple ID.
 * Apple gives free accounts no push notifications, so this build does not register for them.
 */
export const personalBuild = Constants.expoConfig?.extra?.personal === true;
