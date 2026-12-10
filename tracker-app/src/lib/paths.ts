import { Platform } from 'react-native';

/**
 * In the web app, Messages and Reminders are tabs of their own; in the native app they stay under More.
 * Links use these so they open in the right place on each.
 */
export const isWebTabs = Platform.OS === 'web';
export const messagesPath = isWebTabs ? ('/messages' as const) : ('/more/messages' as const);
export const messagePath = isWebTabs ? ('/messages/[id]' as const) : ('/more/messages/[id]' as const);
export const remindersPath = isWebTabs ? ('/reminders' as const) : ('/more/reminders' as const);

/** Web tab bar height above the home indicator (the native bar sizes itself). The add button sits above it. */
export const WEB_TAB_BAR_HEIGHT = 76;
