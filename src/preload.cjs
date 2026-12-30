'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

// No raw ipcRenderer, Node, filesystem or shell objects cross the isolation boundary.
contextBridge.exposeInMainWorld(
  'c64Desktop',
  Object.freeze({
    platform: process.platform,
    vicWifiPause: process.argv.includes('--c64-wifi-pause'),
    checkWifiRecovery: (id, base, password, deviceId, firmware) =>
      ipcRenderer.invoke('c64:wifi-recovery', id, base, password, deviceId, firmware),
    startVic: (id, base, password, wifi) => ipcRenderer.invoke('c64:vic-start', id, base, password, wifi),
    nextVic: (id, count) => ipcRenderer.invoke('c64:vic-next', id, count),
    captureVic: (id, action, data) => ipcRenderer.invoke('c64:vic-capture', id, action, data),
    discoverUltimate: () => ipcRenderer.invoke('c64:discover-ultimate'),
    confirmUltimateHost: (host, deviceId) => ipcRenderer.invoke('c64:confirm-ultimate-host', host, deviceId),
    ultimateControl: (action, options) => ipcRenderer.invoke('c64:ultimate-control', action, options),
    jiffy: (action, options) => ipcRenderer.invoke('c64:jiffy', action, options),
    pcmLightProfile: (action, options) => ipcRenderer.invoke('c64:pcm-light-profile', action, options),
    radioCatalog: (action, payload) => ipcRenderer.invoke('c64:radio-catalog', action, payload),
    radioProfile: (action, options) => ipcRenderer.invoke('c64:radio-profile', action, options),
    syncRadioPassword: (password, host) => ipcRenderer.send('c64:radio-password', password, host),
    studioLighting: (action, options) => ipcRenderer.invoke('c64:studio-lighting', action, options),
    studioRadioAddress: () => ipcRenderer.invoke('c64:studio-radio-address'),
    radioProgram: options => ipcRenderer.invoke('c64:radio-program', options),
    liveKeyboard: (action, payload) => ipcRenderer.invoke('c64:live-keyboard', action, payload),
    setArchiveDropBounds: bounds => ipcRenderer.send('c64:archive-drop-bounds', bounds),
    reportArchiveDrop: result => ipcRenderer.send('c64:archive-drop-result', result),
    openArchiveDropLog: () => ipcRenderer.invoke('c64:archive-drop-log'),
    onArchiveDrop: callback => {
      const handler = (_event, message) => callback(message);
      ipcRenderer.on('c64:archive-drop', handler);
      return () => ipcRenderer.removeListener('c64:archive-drop', handler);
    },
    request: (id, request) => ipcRenderer.invoke('c64:request', id, request),
    copyConnectionStatus: (ultimate, ftp) => ipcRenderer.invoke('c64:copy-connection-status', ultimate, ftp),
    fileIndex: (action, config, payload) => ipcRenderer.invoke('c64:file-index', action, config, payload),
    onFileIndexProgress: callback => {
      const handler = (_event, status) => callback(status);
      ipcRenderer.on('c64:file-index-progress', handler);
      return () => ipcRenderer.removeListener('c64:file-index-progress', handler);
    },

    uploadFile: (id, request, file) => {
      const filePath = webUtils.getPathForFile(file);
      // JavaScript-created Files have no native path and use the normal byte adapter.
      return filePath ? ipcRenderer.invoke('c64:upload-file', id, request, filePath) : null;
    },
    downloadFolder: (id, request, remotePath, name) =>
      ipcRenderer.invoke('c64:download-folder', id, request, remotePath, name),
    saveRemoteFile: (id, request, filename) =>
      ipcRenderer.invoke('c64:save-remote-file', id, request, filename),
    saveDiskImage: (filename, bytes) => ipcRenderer.invoke('c64:save-disk-image', filename, bytes),
    // beforeunload must decide before returning. Only the renderer waits on the native sheets.
    confirmDiskUnload: (filename, bytes) => ipcRenderer.sendSync('c64:confirm-disk-unload', filename, bytes),
    loadPcmReu: (id, host, password, sample, marker) =>
      ipcRenderer.invoke('c64:pcm-load-reu', id, host, password, sample, marker),
    onPcmReuProgress: (id, callback) => {
      const handler = (_event, progress) => {
        if (progress?.id === id) callback(progress.bytes, progress.total);
      };
      ipcRenderer.on('c64:pcm-reu-progress', handler);
      return () => ipcRenderer.removeListener('c64:pcm-reu-progress', handler);
    },
    openTransferMini: data => ipcRenderer.invoke('c64:mini-open', data),
    updateTransferMini: data => ipcRenderer.send('c64:mini-update', data),
    setTransferPaused: (id, paused) => ipcRenderer.invoke('c64:transfer-pause', id, paused),
    onTransferMiniAction: callback => {
      const handler = (_event, id, action) => callback(id, action);
      ipcRenderer.on('c64:mini-action', handler);
      return () => ipcRenderer.removeListener('c64:mini-action', handler);
    },
    onTransferMiniClosed: callback => {
      const handler = () => callback();
      ipcRenderer.on('c64:mini-closed', handler);
      return () => ipcRenderer.removeListener('c64:mini-closed', handler);
    },
    onTransferProgress: (id, callback) => {
      const handler = (_event, progress) => {
        if (progress?.id === id && Number.isFinite(progress.bytes)) callback(progress.bytes);
      };
      ipcRenderer.on('c64:transfer-progress', handler);
      return () => ipcRenderer.removeListener('c64:transfer-progress', handler);
    },
    cancel: id => ipcRenderer.send('c64:cancel', id),
    setLanguage: language => {
      if (['de', 'en'].includes(language)) ipcRenderer.send('c64:language', language);
    },
    // Read once, synchronously, so the stored look is in place before the first
    // paint instead of flashing the default palette first.
    designProfile: Object.freeze(ipcRenderer.sendSync('c64:design-profile-sync')),
    openDesignEditor: () => ipcRenderer.invoke('c64:design-open'),
    onDesignHistory: callback => {
      const handler = (_event, action) => {
        if (action === 'undo' || action === 'redo') callback(action);
      };
      ipcRenderer.on('c64:design-history', handler);
      return () => ipcRenderer.removeListener('c64:design-history', handler);
    },
    previewDesignProfile: profile => ipcRenderer.send('c64:design-preview', profile),
    // One fixed channel, never a generic ipcRenderer.on.
    onDesignProfile: callback => {
      const handler = (_event, profile) => callback(profile);
      ipcRenderer.on('c64:design-profile-changed', handler);
      return () => ipcRenderer.removeListener('c64:design-profile-changed', handler);
    },
    saveDesignProfile: profile => ipcRenderer.invoke('c64:design-profile', 'write', profile),
    resetDesignProfile: () => ipcRenderer.invoke('c64:design-profile', 'reset'),
    exportDesignProfile: profile => ipcRenderer.invoke('c64:design-profile', 'export', profile),
    importDesignProfile: () => ipcRenderer.invoke('c64:design-profile', 'import'),
    openManual: language => ipcRenderer.invoke('c64:manual', language === 'en' ? 'en' : 'de'),
    openFeedbackEmail: () => ipcRenderer.invoke('c64:feedback-email'),
    openIssues: () => ipcRenderer.invoke('c64:report-issue'),
    openLibrary: id => ipcRenderer.invoke('c64:open-library', id),
    customFont: action => ipcRenderer.invoke('c64:custom-font', action),
    setNavigationModules: modules => ipcRenderer.send('c64:navigation-modules', modules),
    checkForUpdate: () => ipcRenderer.invoke('c64:update-check'),
    showUpdates: () => ipcRenderer.send('c64:update-show'),
    onNavigate: callback => {
      const handler = (_event, id) => callback(id);
      ipcRenderer.on('c64:navigate', handler);
      return () => ipcRenderer.removeListener('c64:navigate', handler);
    },
    onShowAbout: callback => {
      const handler = () => callback();
      ipcRenderer.on('c64:show-about', handler);
      ipcRenderer.send('c64:about-ready');
      return () => ipcRenderer.removeListener('c64:show-about', handler);
    },
    credentials: Object.freeze({
      initial: Object.freeze(ipcRenderer.sendSync('c64:credentials-sync')),
      save: (key, value) => ipcRenderer.invoke('c64:credentials', 'save', key, value),
      delete: key => ipcRenderer.invoke('c64:credentials', 'delete', key),
    }),
    sceneArt: Object.freeze({
      list: () => ipcRenderer.invoke('c64:scene-art', 'list'),
      preset: (scene, index) => ipcRenderer.invoke('c64:scene-art', 'preset', scene, index),
      restore: scene => ipcRenderer.invoke('c64:scene-art', 'restore', scene),
      custom: (scene, file) =>
        ipcRenderer.invoke('c64:scene-art', 'custom', scene, webUtils.getPathForFile(file)),
    }),
    getCounterConsent: () => ipcRenderer.sendSync('c64:counter-consent') === true,
    setCounterConsent: allowed =>
      typeof allowed === 'boolean' && ipcRenderer.sendSync('c64:set-counter-consent', allowed) === true,
    onCounterConsent: callback => {
      const handler = (_event, allowed) => callback(allowed === true);
      ipcRenderer.on('c64:counter-consent-changed', handler);
      return () => ipcRenderer.removeListener('c64:counter-consent-changed', handler);
    },
    getInstallCount: () => ipcRenderer.invoke('c64:install-count'),
    hvsc: Object.freeze({
      choose: () => ipcRenderer.invoke('c64:hvsc', 'choose'),
      scan: root => ipcRenderer.invoke('c64:hvsc', 'scan', { root }),
      cancelScan: () => ipcRenderer.invoke('c64:hvsc', 'cancel-scan'),
      onScanProgress: callback => {
        const handler = (_event, progress) => callback(progress);
        ipcRenderer.on('c64:hvsc-scan-progress', handler);
        return () => ipcRenderer.removeListener('c64:hvsc-scan-progress', handler);
      },
      read: file => ipcRenderer.invoke('c64:hvsc', 'read', { path: file }),
      loadIndex: () => ipcRenderer.invoke('c64:hvsc', 'load-index'),
      saveIndex: index => ipcRenderer.invoke('c64:hvsc', 'save-index', index),
      exportScenes: scenes => ipcRenderer.invoke('c64:hvsc', 'export-scenes', scenes),
      importScenes: () => ipcRenderer.invoke('c64:hvsc', 'import-scenes'),
      listOwn: () => ipcRenderer.invoke('c64:hvsc', 'list-own'),
      importFiles: async files => {
        const incoming = Array.from(files || []);
        const batch = incoming.slice(0, 200);
        const payload = await Promise.all(
          batch.map(async file => {
            const nativePath = webUtils.getPathForFile(file);
            return (
              nativePath ||
              (file.size <= 1024 * 1024
                ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
                : null)
            );
          })
        );
        const result = await ipcRenderer.invoke('c64:hvsc', 'import-own', payload);
        const skipped = incoming.length - batch.length;
        return result && skipped ? { ...result, rejected: result.rejected + skipped } : result;
      },
      chooseOwnFiles: () => ipcRenderer.invoke('c64:hvsc', 'choose-own'),
      deleteOwn: paths => ipcRenderer.invoke('c64:hvsc', 'delete-own', paths),
    }),
    version: '4.0.0-beta.2',
  })
);
