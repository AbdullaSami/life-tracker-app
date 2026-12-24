import * as WebBrowser from 'expo-web-browser';

/**
 * Open a file link made by the API (an account statement) in the in-app browser, which shows a PDF
 * and offers Share and Save to Files. The web build (open-file.web.ts) opens a new tab instead.
 *
 * Call it in the button's press, before waiting for the link: the web build has to open its tab then.
 */
export function openFileWhenReady(): { open: (url: string) => Promise<void>; cancel: () => void } {
  return {
    open: async (url) => {
      await WebBrowser.openBrowserAsync(url);
    },
    cancel: () => {},
  };
}
