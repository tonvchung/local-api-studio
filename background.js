const WINDOW_KEY = 'apiStudioWindowId';

async function openAppWindow() {
  const stored = await chrome.storage.local.get(WINDOW_KEY);
  const windowId = stored[WINDOW_KEY];

  if (windowId) {
    try {
      await chrome.windows.update(windowId, { focused: true });
      return windowId;
    } catch {
      await chrome.storage.local.remove(WINDOW_KEY);
    }
  }

  const appWindow = await chrome.windows.create({
    url: chrome.runtime.getURL('app.html'),
    type: 'popup',
    width: 1440,
    height: 920
  });

  await chrome.storage.local.set({ [WINDOW_KEY]: appWindow.id });
  return appWindow.id;
}

chrome.action.onClicked.addListener(openAppWindow);

chrome.windows.onRemoved.addListener(async (windowId) => {
  const stored = await chrome.storage.local.get(WINDOW_KEY);
  if (stored[WINDOW_KEY] === windowId) {
    await chrome.storage.local.remove(WINDOW_KEY);
  }
});
