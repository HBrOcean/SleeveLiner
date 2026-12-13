const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as unknown as T;

const el = {
  counter: $<HTMLSpanElement>('counter'),
  fileList: $<HTMLUListElement>('fileList'),
  empty: $<HTMLDivElement>('empty'),
  pickFiles: $<HTMLButtonElement>('pickFiles'),
  pickFolder: $<HTMLButtonElement>('pickFolder'),
  clearAll: $<HTMLButtonElement>('clearAll'),
  dropzone: $<HTMLDivElement>('dropzone'),
  start: $<HTMLButtonElement>('start'),
  stop: $<HTMLButtonElement>('stop'),
  status: $<HTMLDivElement>('status'),
  bar: $<HTMLElement>('bar'),
  log: $<HTMLPreElement>('log'),
  clearLog: $<HTMLButtonElement>('clearLog'),
  openOut: $<HTMLButtonElement>('openOut'),
  summary: $<HTMLSpanElement>('summary'),
  engineText: $<HTMLSpanElement>('engineText'),
  engineDot: $<HTMLSpanElement>('engineDot'),
  optRecursive: $<HTMLInputElement>('optRecursive'),
  optForce: $<HTMLInputElement>('optForce'),
  optCover: $<HTMLInputElement>('optCover'),
  optLyric: $<HTMLInputElement>('optLyric'),
  optMeta: $<HTMLInputElement>('optMeta'),
  optRename: $<HTMLInputElement>('optRename'),
  optDryRun: $<HTMLInputElement>('optDryRun'),
  optJobs: $<HTMLSelectElement>('optJobs'),
  optTolerance: $<HTMLSelectElement>('optTolerance'),
  optOutdir: $<HTMLInputElement>('optOutdir'),
  toast: $<HTMLDivElement>('toast')
};

const STORAGE_KEY = 'sleeveliner.desktop.options';

let entries: FileEntry[] = [];
let running = false;
let outputDirs: string[] = [];
let toastTimer = 0;

function toast(message: string): void {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.toast.classList.remove('show'), 2600);
}

function formatSize(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return map[ch];
  });
}

function renderFiles(): void {
  el.counter.textContent = String(entries.length);
  el.empty.classList.toggle('hidden', entries.length > 0);
  el.fileList.innerHTML = entries
    .map((entry, index) => {
      const icon = entry.isDir
        ? '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M3 6.5h6l2 2h10v9.5H3z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>'
        : '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/></svg>';
      return (
        '<li class="file-item" data-index="' + index + '">' +
          '<span class="file-icon">' + icon + '</span>' +
          '<span class="file-main">' +
            '<span class="file-name" title="' + escapeHtml(entry.path) + '">' + escapeHtml(entry.name) + '</span>' +
            '<span class="file-sub">' + (entry.isDir ? '文件夹 · ' : formatSize(entry.size) + ' · ') + escapeHtml(entry.dir) + '</span>' +
          '</span>' +
          '<button class="file-remove" type="button" data-remove="' + index + '" title="移除">✕</button>' +
        '</li>'
      );
    })
    .join('');
  el.start.disabled = running || entries.length === 0;
  el.clearAll.disabled = running || entries.length === 0;
}

function addEntries(incoming: FileEntry[]): void {
  const known = new Set(entries.map((entry) => entry.path));
  let added = 0;
  for (const entry of incoming) {
    if (!entry || !entry.path || known.has(entry.path)) continue;
    known.add(entry.path);
    entries.push(entry);
    added += 1;
  }
  if (added > 0) {
    renderFiles();
    toast('已添加 ' + added + ' 项');
  }
}

function setRunning(value: boolean): void {
  running = value;
  el.start.disabled = value || entries.length === 0;
  el.stop.disabled = !value;
  el.pickFiles.disabled = value;
  el.pickFolder.disabled = value;
  el.clearAll.disabled = value || entries.length === 0;
  el.start.textContent = value ? '处理中…' : '开始补全';
}

function normalizeLevel(level: string): string {
  if (level === 'ok' || level === 'bad' || level === 'warn') return level;
  return 'info';
}

function appendLog(line: string, level: string, timestamp = new Date()): void {
  const row = document.createElement('span');
  row.className = 'log-line ' + normalizeLevel(level);
  const time = document.createElement('span');
  time.className = 't';
  time.textContent = timestamp.toLocaleTimeString('zh-CN', { hour12: false });
  const text = document.createElement('span');
  text.textContent = line;
  row.append(time, text);
  el.log.append(row);
  while (el.log.childElementCount > 1500 && el.log.firstElementChild) {
    el.log.firstElementChild.remove();
  }
  el.log.scrollTop = el.log.scrollHeight;
}

function collectOptions(): RunOptions {
  return {
    paths: entries.map((entry) => entry.path),
    recursive: el.optRecursive.checked,
    force: el.optForce.checked,
    cover: el.optCover.checked,
    lyric: el.optLyric.checked,
    meta: el.optMeta.checked,
    rename: el.optRename.checked,
    dryRun: el.optDryRun.checked,
    jobs: Number(el.optJobs.value) || 4,
    tolerance: Number(el.optTolerance.value) || 5,
    outdir: el.optOutdir.value.trim() || 'output'
  };
}

function persistOptions(): void {
  const options = collectOptions();
  const { paths, ...rest } = options;
  void paths;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
  } catch {
    /* ignore storage errors */
  }
}

function restoreOptions(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<RunOptions>;
    el.optRecursive.checked = saved.recursive !== false;
    el.optForce.checked = !!saved.force;
    el.optCover.checked = saved.cover !== false;
    el.optLyric.checked = saved.lyric !== false;
    el.optMeta.checked = saved.meta !== false;
    el.optRename.checked = !!saved.rename;
    el.optDryRun.checked = !!saved.dryRun;
    if (saved.jobs) el.optJobs.value = String(saved.jobs);
    if (saved.tolerance) el.optTolerance.value = String(saved.tolerance);
    if (saved.outdir) el.optOutdir.value = saved.outdir;
  } catch {
    /* ignore invalid storage */
  }
}

async function start(): Promise<void> {
  if (running) return;
  if (!entries.length) {
    toast('请先选择音频文件或文件夹');
    return;
  }
  const options = collectOptions();
  if (!options.cover && !options.lyric && !options.meta && !options.rename) {
    toast('至少选择一项要补全的内容');
    return;
  }
  outputDirs = [];
  el.openOut.disabled = true;
  el.summary.textContent = '';
  el.bar.style.width = '0%';
  el.status.textContent = '正在启动引擎…';
  setRunning(true);
  appendLog('开始新任务 · ' + entries.length + ' 项输入', 'cmd');
  const result = await window.sleeve.start(options);
  if (!result.ok) {
    setRunning(false);
    el.status.textContent = '未启动';
    appendLog(result.error || '启动失败', 'bad');
    toast(result.error || '启动失败');
  }
}

async function stop(): Promise<void> {
  if (!running) return;
  el.status.textContent = '正在停止…';
  await window.sleeve.stop();
}

async function openOutput(): Promise<void> {
  for (const target of outputDirs) {
    const error = await window.sleeve.openPath(target);
    if (!error) return;
  }
  toast('还没有输出目录，处理完成后才能打开');
}

async function pickFiles(): Promise<void> {
  const picked = await window.sleeve.pickFiles();
  addEntries(picked);
}

async function pickFolder(): Promise<void> {
  const picked = await window.sleeve.pickFolder();
  addEntries(picked);
}

function bind(): void {
  el.pickFiles.addEventListener('click', () => { void pickFiles(); });
  el.pickFolder.addEventListener('click', () => { void pickFolder(); });
  el.clearAll.addEventListener('click', () => {
    if (running) return;
    entries = [];
    renderFiles();
  });
  el.fileList.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const remove = target.closest('[data-remove]');
    if (!remove || running) return;
    const index = Number((remove as HTMLElement).dataset.remove);
    if (Number.isInteger(index) && index >= 0) {
      entries.splice(index, 1);
      renderFiles();
    }
  });
  el.start.addEventListener('click', () => { void start(); });
  el.stop.addEventListener('click', () => { void stop(); });
  el.openOut.addEventListener('click', () => { void openOutput(); });
  el.clearLog.addEventListener('click', () => { el.log.textContent = ''; });

  el.dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    el.dropzone.classList.add('drag');
  });
  el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('drag'));
  el.dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    el.dropzone.classList.remove('drag');
    const files = Array.from(event.dataTransfer?.files || []);
    const paths = files
      .map((file) => window.sleeve.pathForFile(file))
      .filter((value): value is string => !!value);
    if (!paths.length) {
      toast('没有读取到可用的文件路径');
      return;
    }
    void window.sleeve.statPaths(paths).then(addEntries);
  });
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());

  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.options input, .options select')
    .forEach((control) => control.addEventListener('change', persistOptions));

  window.addEventListener('keydown', (event) => {
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      if (event.shiftKey) void pickFolder();
      else void pickFiles();
    } else if (event.key === 'Enter' && !running) {
      void start();
    } else if (event.key === 'Escape' && running) {
      void stop();
    }
  });

  window.sleeve.onLog((event) => appendLog(event.line, event.level));
  window.sleeve.onProgress((event) => {
    const percent = event.total > 0 ? Math.round((event.done / event.total) * 100) : 0;
    el.bar.style.width = percent + '%';
    el.status.textContent = event.done + '/' + event.total + ' · ' + event.file;
  });
  window.sleeve.onDone((event) => {
    setRunning(false);
    outputDirs = event.outputDirs || [];
    el.openOut.disabled = outputDirs.length === 0;
    const elapsed = event.elapsed.toFixed(1);
    if (event.code === 0) {
      el.bar.style.width = '100%';
      el.status.textContent = '完成 · 用时 ' + elapsed + 's';
      el.summary.textContent = '处理结束 · 输出到 ' + (outputDirs[0] || '输出目录');
      appendLog('任务完成 · 用时 ' + elapsed + 's', 'ok');
    } else {
      el.status.textContent = (event.code === null ? '已停止' : '结束（退出码 ' + event.code + '）') +
        ' · 用时 ' + elapsed + 's';
      el.summary.textContent = '可查看上方日志定位失败原因';
      appendLog('任务结束 · 退出码 ' + String(event.code), event.code === null ? 'warn' : 'bad');
    }
  });
}

async function showEngine(): Promise<void> {
  const info = await window.sleeve.info();
  el.engineDot.classList.remove('ok', 'bad');
  if (info.engine === 'missing') {
    el.engineDot.classList.add('bad');
    el.engineText.textContent = '处理引擎未就绪';
    return;
  }
  el.engineDot.classList.add('ok');
  const label = info.engine === 'bundled' ? '内置引擎' : 'Python 引擎';
  el.engineText.textContent = label + ' · v' + info.appVersion + ' · ' + info.platform;
}

bind();
restoreOptions();
renderFiles();
void showEngine();

if (new URLSearchParams(location.search).get('smoke') === '1') {
  (window as unknown as {
    __smoke: {
      add(target: string): Promise<void>;
      start(): Promise<void>;
      state(): { running: boolean; count: number };
    };
  }).__smoke = {
    add: async (target: string) => {
      addEntries(await window.sleeve.statPaths([target]));
    },
    start: () => start(),
    state: () => ({ running, count: entries.length })
  };
}
