chrome.action.onClicked.addListener(async tab => {
  if (tab.id && tab.url?.startsWith('https://chatgpt.com/')) {
    try { await chrome.tabs.sendMessage(tab.id, { type: 'GPT_HELPER_TOGGLE' }); }
    catch { await chrome.tabs.create({ url: 'https://chatgpt.com/' }); }
  } else await chrome.tabs.create({ url: 'https://chatgpt.com/' });
});
