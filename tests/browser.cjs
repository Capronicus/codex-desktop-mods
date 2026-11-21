// The Windows release job installs this exact browser driver under NODE_PATH.
// Linux developers can use the driver included in the desktop package.
let driver;
try {
  driver = require.resolve('playwright-core');
} catch (error) {
  if (process.platform !== 'linux' || error.code !== 'MODULE_NOT_FOUND') throw error;
  driver = '/usr/lib/chatgpt/resources/cua_node/lib/node_modules/playwright-core';
}
const {chromium} = require(driver);
function launchBrowser() {
  return chromium.launch(process.platform === 'win32' ? {} : {channel:'chrome', chromiumSandbox:true});
}
module.exports = {chromium, launchBrowser};
