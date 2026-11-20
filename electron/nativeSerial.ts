import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface NativeSerialPortInfo {
  portId: string;
  portName: string;
  displayName: string;
  vendorId?: string;
  productId?: string;
  serialNumber?: string;
}

export interface NativeSerialConnectResult {
  ok: boolean;
  portName?: string;
  error?: string;
}

interface NativeSerialBridgeOptions {
  log?: (level: 'INFO' | 'WARN' | 'ERROR', message: string, detail?: unknown) => void;
}

const VALID_COM_PORT_RE = /^COM\d{1,3}$/i;
const USB_PRIORITY_RE = /(usb|ch340|ch341|ftdi|prolific|cp210|silicon|toledo|upx|serial)/i;

function encodePsCommand(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function getPortPriorityScore(info: NativeSerialPortInfo): number {
  const label = `${info.displayName} ${info.portName}`;
  if (/bluetooth/i.test(label)) return 3;
  if (USB_PRIORITY_RE.test(label) || info.vendorId) return 0;
  if (info.portName.toUpperCase() === 'COM1') return 2;
  return 1;
}

function parseComNumber(portName: string): number {
  const match = portName.match(/\d+/);
  return match ? parseInt(match[0], 10) : 999;
}

function translateSerialError(rawMessage: string, portName: string): string {
  const clean = rawMessage.trim();
  const lower = clean.toLowerCase();

  if (
    lower.includes('access to the port') ||
    lower.includes('acesso à porta') ||
    lower.includes('acesso negado') ||
    lower.includes('access is denied') ||
    lower.includes('unauthorizedaccess')
  ) {
    return `A porta ${portName} está em uso por outro programa ou sem permissão no Windows. Feche outros softwares da balança e tente novamente.`;
  }

  if (
    lower.includes('does not exist') ||
    lower.includes('não existe') ||
    lower.includes('nao existe') ||
    lower.includes('cannot find the file')
  ) {
    return `A porta ${portName} não foi encontrada. Verifique se o cabo USB da balança está conectado.`;
  }

  if (lower.includes('semaphore timeout') || lower.includes('tempo limite')) {
    return `Tempo limite de comunicação na porta ${portName}. Desconecte e reconecte o cabo USB da balança.`;
  }

  return clean
    ? `Não foi possível abrir a porta ${portName}: ${clean}`
    : `Não foi possível abrir a porta ${portName}.`;
}

export class NativeSerialBridge {
  private readonly log?: NativeSerialBridgeOptions['log'];
  private child: ChildProcess | null = null;
  private activePortName: string | null = null;
  private stopFilePath: string | null = null;
  private enqFilePath: string | null = null;
  private isIntentionalDisconnect = false;
  private dataCallbacks = new Set<(base64Chunk: string) => void>();
  private disconnectedCallbacks = new Set<(reason: string) => void>();

  constructor(options: NativeSerialBridgeOptions = {}) {
    this.log = options.log;
  }

  public onData(callback: (base64Chunk: string) => void): () => void {
    this.dataCallbacks.add(callback);
    return () => this.dataCallbacks.delete(callback);
  }

  public onDisconnected(callback: (reason: string) => void): () => void {
    this.disconnectedCallbacks.add(callback);
    return () => this.disconnectedCallbacks.delete(callback);
  }

  public isConnected(): boolean {
    return Boolean(this.child && !this.child.killed && this.activePortName);
  }

  public getActivePortName(): string | null {
    return this.activePortName;
  }

  public async listPorts(): Promise<NativeSerialPortInfo[]> {
    if (process.platform !== 'win32') {
      return [];
    }

    const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
$portNames = @([System.IO.Ports.SerialPort]::GetPortNames() | Where-Object { $_ -match '^COM\\d+$' } | Select-Object -Unique)
$pnpMap = @{}
try {
  $entities = Get-CimInstance Win32_PnPEntity -Filter "Name LIKE '%(COM%'"
  foreach ($item in $entities) {
    if ($item.Name -match '\\((COM\\d+)\\)') {
      $comKey = $matches[1].ToUpperInvariant()
      if (-not $pnpMap.ContainsKey($comKey)) {
        $pnpMap[$comKey] = @{
          name = [string]$item.Name
          pnpId = [string]$item.PNPDeviceID
        }
      }
    }
  }
} catch {}
$results = @()
foreach ($rawPort in $portNames) {
  $com = $rawPort.Trim().ToUpperInvariant()
  $displayName = $com
  $vid = ''
  $pidHex = ''
  if ($pnpMap.ContainsKey($com)) {
    $meta = $pnpMap[$com]
    if ($meta.name) { $displayName = $meta.name }
    if ($meta.pnpId -match 'VID_([0-9A-Fa-f]{4})') { $vid = $matches[1].ToUpperInvariant() }
    if ($meta.pnpId -match 'PID_([0-9A-Fa-f]{4})') { $pidHex = $matches[1].ToUpperInvariant() }
  }
  $results += [PSCustomObject]@{
    portId = $com
    portName = $com
    displayName = $displayName
    vendorId = $vid
    productId = $pidHex
  }
}
$json = ConvertTo-Json -InputObject @($results) -Compress
$b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($json))
[Console]::WriteLine("PORTS:$b64")
[Console]::Out.Flush()
`;

    return await new Promise<NativeSerialPortInfo[]>((resolve) => {
      let stdout = '';
      let settled = false;

      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-InputFormat',
          'None',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          encodePsCommand(psScript)
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
      );

      const finish = (ports: NativeSerialPortInfo[]) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ports);
      };

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignora
        }
        this.log?.('WARN', 'Tempo esgotado ao listar portas COM nativas');
        finish([]);
      }, 6000);

      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });

      child.on('error', (err) => {
        this.log?.('WARN', 'Erro ao executar listagem de portas COM', err);
        finish([]);
      });

      child.on('close', () => {
        try {
          const line = stdout
            .split(/\r?\n/)
            .map((entry) => entry.trim())
            .find((entry) => entry.startsWith('PORTS:'));
          if (!line) {
            finish([]);
            return;
          }
          const jsonStr = Buffer.from(line.slice('PORTS:'.length), 'base64').toString('utf8');
          const parsed = JSON.parse(jsonStr);
          const list: NativeSerialPortInfo[] = Array.isArray(parsed)
            ? parsed
            : parsed && typeof parsed === 'object'
            ? [parsed]
            : [];

          const dedup = new Map<string, NativeSerialPortInfo>();
          for (const entry of list) {
            const portName = String(entry.portName || '').trim().toUpperCase();
            if (!VALID_COM_PORT_RE.test(portName)) continue;
            if (!dedup.has(portName)) {
              dedup.set(portName, {
                portId: portName,
                portName,
                displayName: String(entry.displayName || portName),
                vendorId: entry.vendorId ? String(entry.vendorId) : undefined,
                productId: entry.productId ? String(entry.productId) : undefined
              });
            }
          }

          const sorted = Array.from(dedup.values()).sort((a, b) => {
            const scoreDiff = getPortPriorityScore(a) - getPortPriorityScore(b);
            if (scoreDiff !== 0) return scoreDiff;
            return parseComNumber(a.portName) - parseComNumber(b.portName);
          });

          finish(sorted);
        } catch (err) {
          this.log?.('WARN', 'Falha ao interpretar lista de portas COM nativas', err);
          finish([]);
        }
      });
    });
  }

  public async connect(rawPortName: string, rawBaudRate = 2400): Promise<NativeSerialConnectResult> {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'Ponte serial nativa disponível apenas no Windows.' };
    }

    const portName = String(rawPortName || '').trim().toUpperCase();
    const baudRate = Math.trunc(Number(rawBaudRate));

    if (!VALID_COM_PORT_RE.test(portName) || !Number.isFinite(baudRate) || baudRate < 1200 || baudRate > 115200) {
      return { ok: false, error: 'Porta serial ou velocidade inválida.' };
    }

    await this.disconnect();

    const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const stopFile = path.join(os.tmpdir(), `cantalice-serial-${suffix}.stop`);
    const enqFile = path.join(os.tmpdir(), `cantalice-serial-${suffix}.enq`);

    this.stopFilePath = stopFile;
    this.enqFilePath = enqFile;
    this.isIntentionalDisconnect = false;

    const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$portName = '${portName}'
$baudRate = ${baudRate}
$parentPid = ${process.pid}
$stopFile = '${stopFile.replace(/'/g, "''")}'
$enqFile = '${enqFile.replace(/'/g, "''")}'

function Open-ScalePort([bool]$useSignals) {
  $p = New-Object System.IO.Ports.SerialPort($portName, $baudRate, [System.IO.Ports.Parity]::None, 8, [System.IO.Ports.StopBits]::One)
  try {
    $p.Handshake = [System.IO.Ports.Handshake]::None
    $p.ReadTimeout = 100
    $p.WriteTimeout = 300
    $p.DtrEnable = $useSignals
    $p.RtsEnable = $useSignals
    $p.Open()
    return $p
  } catch {
    try { $p.Dispose() } catch {}
    throw
  }
}

$port = $null
$openError = $null

try {
  $port = Open-ScalePort $true
} catch {
  $openError = $_.Exception.Message
  try {
    $port = Open-ScalePort $false
    $openError = $null
  } catch {
    if ($_.Exception -and $_.Exception.Message) {
      $openError = $_.Exception.Message
    }
  }
}

if (-not $port -or -not $port.IsOpen) {
  $msg = if ($openError) { [string]$openError } else { 'Falha ao abrir porta serial.' }
  $b64Err = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($msg))
  [Console]::WriteLine("ERR:$b64Err")
  [Console]::Out.Flush()
  exit 1
}

[Console]::WriteLine("OPENED:$portName")
[Console]::Out.Flush()

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$lastParentCheckMs = 0L
$lastDataMs = -1L
$lastEnqMs = -1000L
$buf = New-Object byte[] 512
$enqBytes = [byte[]]@(0x05)

try {
  while ($port.IsOpen) {
    if (Test-Path -LiteralPath $stopFile) {
      break
    }

    $now = $sw.ElapsedMilliseconds
    if (($now - $lastParentCheckMs) -ge 1000) {
      $lastParentCheckMs = $now
      try {
        $null = [System.Diagnostics.Process]::GetProcessById($parentPid)
      } catch {
        break
      }
    }

    if (Test-Path -LiteralPath $enqFile) {
      try { Remove-Item -LiteralPath $enqFile -Force } catch {}
      try {
        $port.Write($enqBytes, 0, 1)
        $lastEnqMs = $now
      } catch {}
    }

    try {
      $available = $port.BytesToRead
      if ($available -gt 0) {
        $toRead = [Math]::Min($available, 512)
        $readCount = $port.Read($buf, 0, $toRead)
        if ($readCount -gt 0) {
          $b64Data = [Convert]::ToBase64String($buf, 0, $readCount)
          [Console]::WriteLine("DATA:$b64Data")
          [Console]::Out.Flush()
          $lastDataMs = $now
        }
      }
    } catch [System.TimeoutException] {
      # leitura sem bytes disponíveis
    } catch {
      $errMsg = if ($_.Exception -and $_.Exception.Message) { [string]$_.Exception.Message } else { 'Leitura serial interrompida.' }
      $b64Err = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($errMsg))
      [Console]::WriteLine("ERR:$b64Err")
      [Console]::Out.Flush()
      break
    }

    if (($lastDataMs -lt 0 -or ($now - $lastDataMs) -gt 700) -and ($now - $lastEnqMs) -gt 350) {
      try {
        $port.Write($enqBytes, 0, 1)
        $lastEnqMs = $now
      } catch {}
    }

    [System.Threading.Thread]::Sleep(25)
  }
} finally {
  try {
    if ($port) {
      if ($port.IsOpen) { $port.Close() }
      $port.Dispose()
    }
  } catch {}
  try { if (Test-Path -LiteralPath $stopFile) { Remove-Item -LiteralPath $stopFile -Force } } catch {}
  try { if (Test-Path -LiteralPath $enqFile) { Remove-Item -LiteralPath $enqFile -Force } } catch {}
  [Console]::WriteLine('CLOSED')
  [Console]::Out.Flush()
}
`;

    return await new Promise<NativeSerialConnectResult>((resolve) => {
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-InputFormat',
          'None',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          encodePsCommand(psScript)
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
      );

      this.child = child;

      let settled = false;
      let opened = false;
      let lineBuffer = '';
      let stderrText = '';
      let lastProtocolError = '';

      const resolveConnect = (result: NativeSerialConnectResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(openTimer);
        resolve(result);
      };

      const openTimer = setTimeout(() => {
        if (!settled) {
          this.log?.('WARN', `Tempo esgotado ao abrir porta ${portName}`);
          void this.disconnect();
          resolveConnect({
            ok: false,
            error: `Tempo esgotado ao tentar abrir a porta ${portName}.`
          });
        }
      }, 8000);

      const handleLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;

        if (line.startsWith('OPENED:')) {
          opened = true;
          this.activePortName = portName;
          this.log?.('INFO', `Balança conectada via ponte serial nativa (${portName} @ ${baudRate} bps)`);
          resolveConnect({ ok: true, portName });
          return;
        }

        if (line.startsWith('DATA:')) {
          const b64 = line.slice('DATA:'.length);
          this.dataCallbacks.forEach((cb) => cb(b64));
          return;
        }

        if (line.startsWith('ERR:')) {
          const rawErr = Buffer.from(line.slice('ERR:'.length), 'base64').toString('utf8');
          lastProtocolError = translateSerialError(rawErr, portName);
          this.log?.('WARN', `Erro na ponte serial nativa (${portName}): ${rawErr}`);
          if (!opened) {
            resolveConnect({ ok: false, error: lastProtocolError });
          }
        }
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        lineBuffer += chunk.toString('utf8');
        let idx = lineBuffer.indexOf('\n');
        while (idx !== -1) {
          const line = lineBuffer.slice(0, idx);
          lineBuffer = lineBuffer.slice(idx + 1);
          handleLine(line);
          idx = lineBuffer.indexOf('\n');
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        stderrText += chunk.toString('utf8');
      });

      child.on('error', (err) => {
        this.log?.('ERROR', `Falha ao iniciar processo serial nativo para ${portName}`, err);
        this.cleanupFiles(stopFile, enqFile);
        if (this.child === child) {
          this.child = null;
          this.activePortName = null;
        }
        resolveConnect({
          ok: false,
          error: translateSerialError(err.message || 'Erro ao iniciar leitor serial.', portName)
        });
      });

      child.on('close', () => {
        if (lineBuffer.trim()) {
          handleLine(lineBuffer);
          lineBuffer = '';
        }

        this.cleanupFiles(stopFile, enqFile);
        const wasIntentional = this.isIntentionalDisconnect;
        if (this.child === child) {
          this.child = null;
          this.activePortName = null;
          this.stopFilePath = null;
          this.enqFilePath = null;
        }

        if (!settled) {
          const errMsg = lastProtocolError || translateSerialError(stderrText, portName);
          resolveConnect({ ok: false, error: errMsg });
          return;
        }

        if (opened && !wasIntentional) {
          const reason =
            lastProtocolError || 'Comunicação com a balança foi interrompida ou o cabo USB foi desconectado.';
          this.disconnectedCallbacks.forEach((cb) => cb(reason));
        }
      });
    });
  }

  public sendEnq(): boolean {
    if (!this.isConnected() || !this.enqFilePath) {
      return false;
    }
    try {
      fs.writeFileSync(this.enqFilePath, '1', 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  public async disconnect(): Promise<void> {
    const activeChild = this.child;
    const stopFile = this.stopFilePath;
    const enqFile = this.enqFilePath;

    this.isIntentionalDisconnect = true;
    this.activePortName = null;

    if (!activeChild) {
      this.cleanupFiles(stopFile, enqFile);
      this.stopFilePath = null;
      this.enqFilePath = null;
      return;
    }

    if (stopFile) {
      try {
        fs.writeFileSync(stopFile, '1', 'utf8');
      } catch {
        // ignora
      }
    }

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(killTimer);
        resolve();
      };

      activeChild.once('close', finish);

      const killTimer = setTimeout(() => {
        if (!activeChild.killed) {
          try {
            activeChild.kill();
          } catch {
            // ignora
          }
        }
        finish();
      }, 600);
    });

    this.cleanupFiles(stopFile, enqFile);
    if (this.child === activeChild) {
      this.child = null;
      this.stopFilePath = null;
      this.enqFilePath = null;
    }
  }

  private cleanupFiles(stopFile: string | null, enqFile: string | null): void {
    for (const target of [stopFile, enqFile]) {
      if (!target) continue;
      try {
        fs.rmSync(target, { force: true });
      } catch {
        // ignora
      }
    }
  }
}
