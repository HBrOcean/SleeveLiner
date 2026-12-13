type LogLevel = 'info' | 'ok' | 'bad' | 'warn';

interface FileEntry {
  path: string;
  name: string;
  dir: string;
  size: number;
  isDir: boolean;
}

interface RunOptions {
  paths: string[];
  recursive: boolean;
  force: boolean;
  cover: boolean;
  lyric: boolean;
  meta: boolean;
  rename: boolean;
  dryRun: boolean;
  jobs: number;
  tolerance: number;
  outdir: string;
}

interface EngineInfo {
  appVersion: string;
  platform: string;
  engine: 'bundled' | 'python' | 'missing';
  enginePath: string;
  node: string;
}

interface LogEvent {
  line: string;
  level: LogLevel;
}

interface ProgressEvent {
  done: number;
  total: number;
  file: string;
}

interface DoneEvent {
  code: number | null;
  elapsed: number;
  error?: string;
  outputDirs?: string[];
}

interface SleeveAPI {
  info(): Promise<EngineInfo>;
  pickFiles(): Promise<FileEntry[]>;
  pickFolder(): Promise<FileEntry[]>;
  statPaths(paths: string[]): Promise<FileEntry[]>;
  pathForFile(file: File): string;
  start(options: RunOptions): Promise<{ ok: boolean; error?: string }>;
  stop(): Promise<void>;
  openPath(target: string): Promise<string>;
  onLog(listener: (event: LogEvent) => void): () => void;
  onProgress(listener: (event: ProgressEvent) => void): () => void;
  onDone(listener: (event: DoneEvent) => void): () => void;
}

interface Window {
  sleeve: SleeveAPI;
}
