import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('museDesktop', {
  isElectron: true,
  getInfo: () => ipcRenderer.invoke('desktop:info'),
});
