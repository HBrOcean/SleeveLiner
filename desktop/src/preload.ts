import { contextBridge, ipcRenderer, webUtils } from 'electron';

const api: SleeveAPI = {
  info: () => ipcRenderer.invoke('app:info'),
  pickFiles: () => ipcRenderer.invoke('dialog:files'),
  pickFolder: () => ipcRenderer.invoke('dialog:folder'),
  statPaths: (paths: string[]) => ipcRenderer.invoke('paths:stat', paths),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  start: (options: RunOptions) => ipcRenderer.invoke('run:start', options),
  stop: () => ipcRenderer.invoke('run:stop'),
  openPath: (target: string) => ipcRenderer.invoke('shell:open', target),
  onLog: (listener: (event: LogEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: LogEvent) => listener(payload);
    ipcRenderer.on('run:log', handler);
    return () => ipcRenderer.removeListener('run:log', handler);
  },
  onProgress: (listener: (event: ProgressEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ProgressEvent) => listener(payload);
    ipcRenderer.on('run:progress', handler);
    return () => ipcRenderer.removeListener('run:progress', handler);
  },
  onDone: (listener: (event: DoneEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: DoneEvent) => listener(payload);
    ipcRenderer.on('run:done', handler);
    return () => ipcRenderer.removeListener('run:done', handler);
  }
};

contextBridge.exposeInMainWorld('sleeve', api);
