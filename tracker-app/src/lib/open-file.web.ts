/**
 * Web build: browsers only allow a new tab straight from a tap, so the tab opens at once (blank)
 * and gets the file's address when the link is ready. Without a tab (blocked), the page goes to the file.
 */
export function openFileWhenReady(): { open: (url: string) => Promise<void>; cancel: () => void } {
  const tab = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  return {
    open: async (url) => {
      if (tab && !tab.closed) tab.location.href = url;
      else window.location.assign(url);
    },
    cancel: () => tab?.close(),
  };
}
