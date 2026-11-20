import fs from 'node:fs';
import path from 'node:path';

const VALID_KEY_RE = /^[a-zA-Z0-9_-]+$/;
const MAX_RENAME_RETRIES = 6;
const RENAME_RETRY_DELAY_MS = 25;
const DAILY_SNAPSHOT_RETENTION_DAYS = 30;

function sleepSync(ms: number): void {
  try {
    const sab = new SharedArrayBuffer(4);
    Atomics.wait(new Int32Array(sab), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // fallback curto caso SharedArrayBuffer não esteja disponível
    }
  }
}

function getLocalDateStamp(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidJson(raw: string): boolean {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

export class DesktopStorage {
  private readonly baseDataDir: string;
  private readonly backupsDir: string;
  private readonly lastContentByKey = new Map<string, string>();
  private readonly lastPrunedDateByKey = new Map<string, string>();

  constructor(baseDataDir: string) {
    this.baseDataDir = path.resolve(baseDataDir);
    this.backupsDir = path.join(this.baseDataDir, 'backups');
  }

  public getDataDir(): string {
    return this.baseDataDir;
  }

  public getBackupsDir(): string {
    return this.backupsDir;
  }

  private sanitizeKey(key: string): string {
    if (!VALID_KEY_RE.test(key)) {
      throw new Error(`Chave de armazenamento inválida: "${key}"`);
    }
    return key;
  }

  private getMainFilePath(safeKey: string): string {
    return path.join(this.baseDataDir, `${safeKey}.json`);
  }

  private getBackupFilePath(safeKey: string): string {
    return path.join(this.baseDataDir, `${safeKey}.json.bak`);
  }

  private ensureDirs(): void {
    fs.mkdirSync(this.baseDataDir, { recursive: true });
    fs.mkdirSync(this.backupsDir, { recursive: true });
  }

  private renameWithRetry(src: string, dest: string): void {
    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_RENAME_RETRIES; attempt++) {
      try {
        fs.renameSync(src, dest);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        lastError = err;
        if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && attempt < MAX_RENAME_RETRIES - 1) {
          sleepSync(RENAME_RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  }

  private writeAtomicFile(targetPath: string, content: string): void {
    const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
    let fd: number | null = null;
    try {
      fd = fs.openSync(tmpPath, 'w');
      fs.writeFileSync(fd, content, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = null;
      this.renameWithRetry(tmpPath, targetPath);
    } catch (err) {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignora erro ao fechar descriptor
        }
      }
      try {
        if (fs.existsSync(tmpPath)) {
          fs.rmSync(tmpPath, { force: true });
        }
      } catch {
        // ignora erro ao remover temporário
      }
      throw err;
    }
  }

  private writeDailySnapshot(safeKey: string, content: string): void {
    try {
      const today = getLocalDateStamp();
      const snapshotPath = path.join(this.backupsDir, `${safeKey}-${today}.json`);
      this.writeAtomicFile(snapshotPath, content);
      if (this.lastPrunedDateByKey.get(safeKey) !== today) {
        this.pruneOldSnapshots(safeKey);
        this.lastPrunedDateByKey.set(safeKey, today);
      }
    } catch {
      // Snapshot diário não deve impedir a operação principal de gravação
    }
  }

  private pruneOldSnapshots(safeKey: string): void {
    try {
      const prefix = `${safeKey}-`;
      const suffix = '.json';
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - DAILY_SNAPSHOT_RETENTION_DAYS);
      const cutoffStamp = getLocalDateStamp(cutoffDate);

      for (const entry of fs.readdirSync(this.backupsDir)) {
        if (!entry.startsWith(prefix) || !entry.endsWith(suffix)) continue;
        const stamp = entry.slice(prefix.length, -suffix.length);
        if (/^\d{4}-\d{2}-\d{2}$/.test(stamp) && stamp < cutoffStamp) {
          fs.rmSync(path.join(this.backupsDir, entry), { force: true });
        }
      }
    } catch {
      // Ignora erro de limpeza de backups antigos
    }
  }

  public getItem(key: string): string | null {
    const safeKey = this.sanitizeKey(key);
    const mainPath = this.getMainFilePath(safeKey);
    const bakPath = this.getBackupFilePath(safeKey);

    if (fs.existsSync(mainPath)) {
      try {
        const raw = fs.readFileSync(mainPath, 'utf8');
        if (isValidJson(raw)) {
          this.lastContentByKey.set(safeKey, raw);
          return raw;
        }
      } catch {
        // Tenta fallback no backup .bak abaixo
      }
    }

    if (fs.existsSync(bakPath)) {
      try {
        const bakRaw = fs.readFileSync(bakPath, 'utf8');
        if (isValidJson(bakRaw)) {
          try {
            this.ensureDirs();
            this.writeAtomicFile(mainPath, bakRaw);
          } catch {
            // Mesmo se a restauração imediata falhar, devolve o conteúdo íntegro do backup
          }
          this.lastContentByKey.set(safeKey, bakRaw);
          return bakRaw;
        }
      } catch {
        return null;
      }
    }

    return null;
  }

  public setItem(key: string, value: string): boolean {
    const safeKey = this.sanitizeKey(key);
    if (!isValidJson(value)) {
      throw new Error(`Conteúdo JSON inválido para a chave "${safeKey}"`);
    }

    const mainPath = this.getMainFilePath(safeKey);
    if (this.lastContentByKey.get(safeKey) === value && fs.existsSync(mainPath)) {
      return true;
    }

    this.ensureDirs();
    const bakPath = this.getBackupFilePath(safeKey);

    if (fs.existsSync(mainPath)) {
      try {
        const currentRaw = fs.readFileSync(mainPath, 'utf8');
        if (currentRaw === value) {
          this.lastContentByKey.set(safeKey, value);
          return true;
        }
        if (isValidJson(currentRaw)) {
          this.writeAtomicFile(bakPath, currentRaw);
        }
      } catch {
        // Segue gravando o novo arquivo principal
      }
    }

    this.writeAtomicFile(mainPath, value);
    this.lastContentByKey.set(safeKey, value);
    this.writeDailySnapshot(safeKey, value);
    return true;
  }

  public removeItem(key: string): boolean {
    const safeKey = this.sanitizeKey(key);
    const mainPath = this.getMainFilePath(safeKey);
    const bakPath = this.getBackupFilePath(safeKey);

    this.lastContentByKey.delete(safeKey);
    this.lastPrunedDateByKey.delete(safeKey);

    try {
      fs.rmSync(mainPath, { force: true });
      fs.rmSync(bakPath, { force: true });
      return true;
    } catch {
      return false;
    }
  }
}
