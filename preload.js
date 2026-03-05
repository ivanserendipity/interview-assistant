'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  captureScreen: () => ipcRenderer.invoke('capture:full'),
  openRegionSelector: () => ipcRenderer.invoke('open-region-selector'),
  selectRegion: (bounds) => ipcRenderer.invoke('region:selected', bounds),
  cancelRegion: () => ipcRenderer.invoke('region:cancel'),

  getSettings: () => ipcRenderer.invoke('settings:getAll'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  openSettings: () => ipcRenderer.invoke('open-settings'),

  toggleOverlay: () => ipcRenderer.invoke('overlay:toggle'),
  setPassthrough: (enable) => ipcRenderer.invoke('overlay:setPassthrough', enable),
  setPosition: (x, y) => ipcRenderer.invoke('overlay:setPosition', x, y),
  dragStart: () => ipcRenderer.invoke('overlay:dragStart'),
  dragMove: (dx, dy) => ipcRenderer.invoke('overlay:dragMove', dx, dy),
  dragEnd: () => ipcRenderer.invoke('overlay:dragEnd'),

  onAnalysisStart: (cb) => {
    const fn = () => cb();
    ipcRenderer.on('analysis-start', fn);
    return () => ipcRenderer.removeListener('analysis-start', fn);
  },
  onAnalysisProgress: (cb) => {
    const fn = (_, msg) => cb(msg);
    ipcRenderer.on('analysis-progress', fn);
    return () => ipcRenderer.removeListener('analysis-progress', fn);
  },
  onAnalysisComplete: (cb) => {
    const fn = (_, result) => cb(result);
    ipcRenderer.on('analysis-complete', fn);
    return () => ipcRenderer.removeListener('analysis-complete', fn);
  },
  onError: (cb) => {
    const fn = (_, msg) => cb(msg);
    ipcRenderer.on('show-error', fn);
    return () => ipcRenderer.removeListener('show-error', fn);
  },
  onOpacityChanged: (cb) => {
    const fn = (_, val) => cb(val);
    ipcRenderer.on('opacity-changed', fn);
    return () => ipcRenderer.removeListener('opacity-changed', fn);
  },
  onScroll: (cb) => {
    const fn = (_, delta) => cb(delta);
    ipcRenderer.on('scroll', fn);
    return () => ipcRenderer.removeListener('scroll', fn);
  }
});
