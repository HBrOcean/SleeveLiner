import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  shell
} from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const APP_VERSION = '0.2.6.1';
const AUDIO_EXTS = ['.mp3', '.flac', '.m4a', '.ogg', '.opus', '.oga'];
const isWindows = process.platform === 'win32';
const SMOKE_RUN_INDEX = process.argv.indexOf('--smoke-run');
const SMOKE_PATH = SMOKE_RUN_INDEX >= 0 ? process.argv[SMOKE_RUN_INDEX + 1] || '' : '';

let mainWindow: BrowserWindow | null = null;
let child: ChildProcessWithoutNullStreams | null = null;
let runningSince = 0;

interface Engine {
  kind: 'bundled' | 'python';
  command: string;
  prefixArgs: string[];
  path: string;
}

function findEngine(): Engine | null {
  if (process.env.SLEEVELINER_CLI) {
    const custom = path.resolve(process.env.SLEEVELINER_CLI);
    if (fs.existsSync(custom)) {
      return { kind: 'bundled', command: custom, prefixArgs: [], path: custom };
    }
  }

  const exe = isWindows ? 'sleeve_liner.exe' : 'sleeve_liner';
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', exe),
    path.join(__dirname, '..', 'bin', exe)
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return { kind: 'bundled', command: candidate, prefixArgs: [], path: candidate };
    }
  }

  const script = path.resolve(__dirname, '..', '..', 'sleeve_liner.py');
  if (fs.existsSync(script)) {
    return {
      kind: 'python',
      command: isWindows ? 'python' : 'python3',
      prefixArgs: ['-u', script],
      path: script
    };
  }
  return null;
}

function statEntry(target: string): FileEntry {
  let stat: fs.Stats | null = null;
  try {
    stat = fs.statSync(target);
  } catch {
    stat = null;
  }
  const base = path.basename(target) || target;
  return {
    path: target,
    name: base,
    dir: path.dirname(target),
    size: stat && stat.isFile() ? stat.size : 0,
    isDir: !!stat && stat.isDirectory()
  };
}

function uniquePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of paths) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const resolved = path.resolve(raw);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    out.push(resolved);
  }
  return out;
}

function safeOutputDirs(paths: string[], outdir: string): string[] {
  const name = outdir.trim() || 'output';
  const dirs = new Set<string>();
  for (const target of paths) {
    try {
      const stat = fs.statSync(target);
      const root = stat.isDirectory() ? target : path.dirname(target);
      dirs.add(path.join(root, name));
    } catch {
      /* ignore missing path */
    }
  }
  return [...dirs];
}

function classify(line: string): LogLevel {
  if (/[✗×]|错误|失败|异常|无法/.test(line)) return 'bad';
  if (/✓|成功|已导出|已复制|完成/.test(line)) return 'ok';
  if (/⚠|跳过|警告|风险|限流|熔断/.test(line)) return 'warn';
  return 'info';
}

function sendLog(line: string, level?: LogLevel): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('run:log', { line, level: level || classify(line) });
}

function buildArgs(options: RunOptions, engine: Engine): string[] {
  const args = [...engine.prefixArgs];
  if (options.recursive) args.push('-r');
  if (options.force) args.push('--force');
  if (!options.cover) args.push('--no-cover');
  if (!options.lyric) args.push('--no-lyric');
  if (!options.meta) args.push('--no-meta');
  if (options.rename) args.push('--rename');
  if (options.dryRun) args.push('--dry-run');
  const jobs = Math.max(1, Math.min(12, Number(options.jobs) || 4));
  const tolerance = Math.max(1, Math.min(30, Number(options.tolerance) || 5));
  args.push('--jobs', String(jobs), '--tol', String(tolerance));
  if (options.outdir && options.outdir.trim() && options.outdir.trim() !== 'output') {
    args.push('--outdir', options.outdir.trim());
  }
  args.push(...options.paths);
  return args;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 940,
    minHeight: 620,
    backgroundColor: '#F1EBDF',
    title: 'SleeveLiner',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(
    path.join(__dirname, 'renderer', 'index.html'),
    SMOKE_PATH ? { query: { smoke: '1' } } : undefined
  );

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:')) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (SMOKE_PATH) {
    mainWindow.webContents.once('did-finish-load', () => {
      const target = mainWindow;
      if (!target) return;
      const started = Date.now();
      setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        void mainWindow.webContents.executeJavaScript(
          `window.__smoke.add(${JSON.stringify(SMOKE_PATH)}).then(() => window.__smoke.start())`
        );
      }, 400);

      const timer = setInterval(() => {
        if (!mainWindow || mainWindow.isDestroyed()) {
          clearInterval(timer);
          return;
        }
        void mainWindow.webContents
          .executeJavaScript('window.__smoke.state()')
          .then(async (state: { running: boolean; count: number }) => {
            const elapsed = Date.now() - started;
            const finished = state && state.count > 0 && state.running === false && elapsed > 4000;
            if (!finished && elapsed < 180000) return;
            clearInterval(timer);
            await new Promise((resolve) => setTimeout(resolve, 700));
            if (!mainWindow || mainWindow.isDestroyed()) return;
            const logText = await mainWindow.webContents.executeJavaScript(
              "document.getElementById('log').innerText"
            );
            fs.writeFileSync(
              path.join(app.getPath('temp'), 'sleeveliner-run.log'),
              String(logText || '')
            );
            const image = await mainWindow.webContents.capturePage();
            fs.writeFileSync(
              path.join(app.getPath('temp'), 'sleeveliner-run.png'),
              image.toPNG()
            );
            app.quit();
          })
          .catch(() => {
            /* renderer not ready yet */
          });
      }, 1200);
    });
  } else if (process.argv.includes('--smoke-test')) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        const target = mainWindow;
        if (!target) return;
        void target.webContents.capturePage().then((image) => {
          fs.writeFileSync(path.join(app.getPath('temp'), 'sleeveliner-desktop.png'), image.toPNG());
          app.quit();
        });
      }, 1200);
    });
  }
}

function buildMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [];
  if (process.platform === 'darwin') {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    });
  }
  template.push(
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' }
      ]
    }
  );
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc(): void {
  ipcMain.handle('app:info', (): EngineInfo => {
    const engine = findEngine();
    return {
      appVersion: APP_VERSION,
      platform: process.platform,
      engine: engine ? engine.kind : 'missing',
      enginePath: engine ? engine.path : '',
      node: process.versions.node
    };
  });

  ipcMain.handle('dialog:files', async (): Promise<FileEntry[]> => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择音频文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '音频文件', extensions: AUDIO_EXTS.map((x) => x.slice(1)) },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (result.canceled) return [];
    return uniquePaths(result.filePaths).map(statEntry);
  });

  ipcMain.handle('dialog:folder', async (): Promise<FileEntry[]> => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择音乐文件夹',
      properties: ['openDirectory']
    });
    if (result.canceled) return [];
    return uniquePaths(result.filePaths).map(statEntry);
  });

  ipcMain.handle('paths:stat', (_event, paths: string[]): FileEntry[] => {
    return uniquePaths(Array.isArray(paths) ? paths : []).map(statEntry);
  });

  ipcMain.handle('shell:open', async (_event, target: string): Promise<string> => {
    if (!target || !fs.existsSync(target)) return '目录还不存在';
    const error = await shell.openPath(target);
    return error || '';
  });

  ipcMain.handle('run:start', async (_event, options: RunOptions) => {
    if (child) return { ok: false, error: '已有任务正在运行' };
    const engine = findEngine();
    if (!engine) {
      return { ok: false, error: '未找到处理引擎（sleeve_liner）。开发环境请安装 Python 依赖。' };
    }
    const paths = uniquePaths(Array.isArray(options.paths) ? options.paths : []);
    if (!paths.length) return { ok: false, error: '请先选择音频文件或文件夹' };
    for (const target of paths) {
      if (!fs.existsSync(target)) return { ok: false, error: '路径不存在：' + target };
    }

    const args = buildArgs({ ...options, paths }, engine);
    runningSince = Date.now();
    sendLog('$ ' + [engine.command, ...args].join(' '), 'info');

    try {
      child = spawn(engine.command, args, {
        cwd: path.dirname(paths[0]),
        env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' },
        windowsHide: true
      });
    } catch (error) {
      child = null;
      return { ok: false, error: (error as Error).message };
    }

    const handleLine = (line: string) => {
      if (!line.trim()) return;
      const match = line.match(/^\[(\d+)\/(\d+)\]\s+(.*)$/);
      if (match && mainWindow) {
        mainWindow.webContents.send('run:progress', {
          done: Number(match[1]),
          total: Number(match[2]),
          file: match[3]
        });
      }
      sendLog(line);
    };

    if (child.stdout) {
      readline.createInterface({ input: child.stdout }).on('line', handleLine);
    }
    if (child.stderr) {
      readline.createInterface({ input: child.stderr }).on('line', (line) => {
        if (line.trim()) sendLog(line, 'bad');
      });
    }

    const active = child;
    active.on('error', (error) => {
      sendLog('[启动失败] ' + error.message, 'bad');
    });
    active.on('close', (code) => {
      const elapsed = (Date.now() - runningSince) / 1000;
      child = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('run:done', {
          code,
          elapsed,
          outputDirs: safeOutputDirs(paths, options.outdir)
        });
      }
    });

    return { ok: true };
  });

  ipcMain.handle('run:stop', async () => {
    if (!child) return;
    const pid = child.pid;
    if (!pid) return;
    if (isWindows) {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
    } else {
      child.kill('SIGTERM');
    }
    sendLog('正在停止任务…', 'warn');
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    buildMenu();
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
