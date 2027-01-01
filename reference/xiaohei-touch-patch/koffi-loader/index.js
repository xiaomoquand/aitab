// xh-touch loader: keep the original koffi export, load the local touch patch first.
try {
  var __xhPath = require('path');
  var __xhInstall = __xhPath.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'xh_touch', 'install.js');
  require(__xhInstall);
} catch (e) { try { console.error('[xh-touch] loader failed', e && e.message || e); } catch (_) {} }
module.exports = require('./win32_x64/koffi.node');
