import { ScaleConnectionStatus, ScaleReading } from '../types';

/**
 * Declaração de tipos mínimos para a Web Serial API (W3C standard)
 */
export interface SerialPortOptions {
  baudRate: number;
  dataBits?: 7 | 8;
  stopBits?: 1 | 2;
  parity?: 'none' | 'even' | 'odd';
  bufferSize?: number;
  flowControl?: 'none' | 'hardware';
}

export interface SerialPort {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: SerialPortOptions): Promise<void>;
  close(): Promise<void>;
  setSignals?(signals: {
    dataTerminalReady?: boolean;
    requestToSend?: boolean;
    break?: boolean;
  }): Promise<void>;
  forget?(): Promise<void>;
}

export interface SerialEvent extends Event {
  port: SerialPort;
}

export interface Serial {
  requestPort(options?: {
    filters?: Array<{ usbVendorId?: number; usbProductId?: number }>;
  }): Promise<SerialPort>;
  getPorts(): Promise<SerialPort[]>;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

declare global {
  interface Navigator {
    serial?: Serial;
  }
}

export interface ScaleDiagnosticInfo {
  bytesReceived: number;
  lastRawFrame: string;
}

type ReadingCallback = (reading: ScaleReading) => void;
type StatusCallback = (status: ScaleConnectionStatus, errorMsg?: string) => void;
type DiagnosticCallback = (info: ScaleDiagnosticInfo) => void;

const ENQ_BYTE = new Uint8Array([0x05]);

function useNativeDesktopSerial(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.cantaliceDesktop?.isDesktop && window.cantaliceDesktop?.nativeSerial?.isAvailable)
  );
}

class ScaleSerialService {
  private port: SerialPort | null = null;
  private nativePortName: string | null = null;
  private nativeListenersInitialized = false;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private readableStreamClosed: Promise<void> | null = null;
  private isReading = false;
  private isConnecting = false;
  private status: ScaleConnectionStatus = 'DISCONNECTED';
  private buffer = '';
  private baudRate = 2400;

  // Diagnóstico e polling ENQ automático
  private bytesReceived = 0;
  private lastRawFrame = '';
  private lastDataTimestamp = 0;
  private enqIntervalId: ReturnType<typeof setInterval> | null = null;

  private readingCallbacks: Set<ReadingCallback> = new Set();
  private statusCallbacks: Set<StatusCallback> = new Set();
  private diagnosticCallbacks: Set<DiagnosticCallback> = new Set();

  constructor() {
    this.setupHardwareEventListeners();
    this.setupNativeListeners();
  }

  public isSupported(): boolean {
    return (
      useNativeDesktopSerial() ||
      (typeof navigator !== 'undefined' && 'serial' in navigator && !!navigator.serial)
    );
  }

  private setupNativeListeners() {
    if (this.nativeListenersInitialized || !useNativeDesktopSerial()) return;
    const native = window.cantaliceDesktop?.nativeSerial;
    if (!native) return;

    this.nativeListenersInitialized = true;
    native.onData((base64Chunk) => {
      try {
        const chunk = atob(base64Chunk);
        if (chunk) {
          this.processIncomingChunk(chunk);
        }
      } catch (err) {
        console.warn('Erro ao decodificar dados da balança nativa:', err);
      }
    });

    native.onDisconnected((reason) => {
      this.nativePortName = null;
      this.isReading = false;
      this.setStatus('DISCONNECTED', reason);
    });
  }

  private setupHardwareEventListeners() {
    if (typeof navigator === 'undefined' || !('serial' in navigator) || !navigator.serial) return;

    navigator.serial.addEventListener('disconnect', ((event: Event) => {
      const serialEvt = event as unknown as SerialEvent;
      if (this.port && serialEvt.port === this.port) {
        this.handlePortDisconnect('Cabo USB da balança foi desconectado.');
      }
    }) as EventListener);
  }

  public getStatus(): ScaleConnectionStatus {
    if (!this.isSupported()) return 'UNSUPPORTED';
    return this.status;
  }

  public getBaudRate(): number {
    return this.baudRate;
  }

  public async setBaudRate(newBaudRate: number): Promise<void> {
    this.baudRate = newBaudRate;
    if (useNativeDesktopSerial() && this.nativePortName && this.status === 'CONNECTED') {
      await this.connectNativePort(this.nativePortName);
      return;
    }
    // Se já estiver conectado (Web Serial), reconecta na mesma porta com o novo baud rate
    if (this.port && this.status === 'CONNECTED') {
      const currentPort = this.port;
      this.isReading = false;
      await this.cleanupResources();
      await this.connectWithPort(currentPort);
    }
  }

  public onReading(callback: ReadingCallback): () => void {
    this.readingCallbacks.add(callback);
    return () => this.readingCallbacks.delete(callback);
  }

  public onStatusChange(callback: StatusCallback): () => void {
    this.statusCallbacks.add(callback);
    return () => this.statusCallbacks.delete(callback);
  }

  public onDiagnostic(callback: DiagnosticCallback): () => void {
    this.diagnosticCallbacks.add(callback);
    return () => this.diagnosticCallbacks.delete(callback);
  }

  private setStatus(newStatus: ScaleConnectionStatus, errorMsg?: string) {
    this.status = newStatus;
    this.statusCallbacks.forEach((cb) => cb(newStatus, errorMsg));
  }

  private dispatchReading(reading: ScaleReading) {
    this.readingCallbacks.forEach((cb) => cb(reading));
  }

  private dispatchDiagnostic() {
    const info: ScaleDiagnosticInfo = {
      bytesReceived: this.bytesReceived,
      lastRawFrame: this.lastRawFrame
    };
    this.diagnosticCallbacks.forEach((cb) => cb(info));
  }

  /**
   * Tenta auto-reconexão silenciosa com portas previamente autorizadas pelo usuário
   */
  public async initAutoConnect(): Promise<boolean> {
    if (useNativeDesktopSerial()) {
      this.setupNativeListeners();
      const native = window.cantaliceDesktop?.nativeSerial;
      if (!native) return false;
      if (this.isConnecting || (this.status === 'CONNECTED' && this.nativePortName)) {
        return this.status === 'CONNECTED';
      }

      this.isConnecting = true;
      try {
        const saved = await native.getSavedPort();
        if (saved?.portName) {
          const ports = await native.listPorts();
          const match = ports.find(
            (p) => p.portName.toUpperCase() === saved.portName.toUpperCase()
          );
          if (match) {
            if (saved.baudRate) {
              this.baudRate = saved.baudRate;
            }
            return await this.connectNativePort(match.portName);
          }
        }
      } catch (err) {
        console.warn('Auto-reconexão nativa com balança serial falhou:', err);
      } finally {
        this.isConnecting = false;
      }

      this.setStatus('DISCONNECTED');
      return false;
    }

    if (!this.isSupported() || !navigator.serial) {
      this.setStatus('UNSUPPORTED');
      return false;
    }

    if (this.isConnecting || this.status === 'CONNECTED') {
      return this.status === 'CONNECTED';
    }

    try {
      const ports = await navigator.serial.getPorts();
      if (ports.length > 0 && !this.port && !this.isConnecting) {
        return await this.connectWithPort(ports[0]);
      }
    } catch (err) {
      console.warn('Auto-reconexão com balança serial não pôde ser concluída:', err);
    }

    this.setStatus('DISCONNECTED');
    return false;
  }

  /**
   * Solicita autorização de porta USB ao usuário via diálogo do app ou navegador
   */
  public async requestAndConnect(): Promise<boolean> {
    if (useNativeDesktopSerial()) {
      this.setupNativeListeners();
      const native = window.cantaliceDesktop?.nativeSerial;
      if (!native || this.isConnecting) {
        return false;
      }

      this.isConnecting = true;
      try {
        this.setStatus('CONNECTING');
        const ports = await native.listPorts();
        const chosenPortName = await new Promise<string>((resolve) => {
          window.dispatchEvent(
            new CustomEvent('cantalice:native-serial-picker', {
              detail: { ports, resolve }
            })
          );
        });

        if (!chosenPortName) {
          this.setStatus('DISCONNECTED');
          return false;
        }

        return await this.connectNativePort(chosenPortName);
      } catch (error: any) {
        const msg = error?.message || 'Falha ao conectar com a porta serial da balança.';
        this.setStatus('ERROR', msg);
        return false;
      } finally {
        this.isConnecting = false;
      }
    }

    if (!this.isSupported() || !navigator.serial) {
      this.setStatus('UNSUPPORTED', 'Web Serial API não é suportada neste navegador.');
      return false;
    }

    if (this.isConnecting) {
      return false;
    }

    try {
      this.setStatus('CONNECTING');
      const selectedPort = await navigator.serial.requestPort();
      return await this.connectWithPort(selectedPort);
    } catch (error: any) {
      if (error?.name === 'NotFoundError') {
        this.setStatus('DISCONNECTED');
        return false;
      }
      const msg = error?.message || 'Falha ao solicitar porta serial da balança.';
      this.setStatus('ERROR', msg);
      return false;
    }
  }

  private async connectNativePort(portName: string): Promise<boolean> {
    const native = window.cantaliceDesktop?.nativeSerial;
    if (!native) return false;

    this.bytesReceived = 0;
    this.lastRawFrame = '';
    this.lastDataTimestamp = 0;
    this.buffer = '';
    this.dispatchDiagnostic();

    const res = await native.connect(portName, this.baudRate);
    if (res.ok) {
      this.nativePortName = res.portName || portName;
      this.isReading = true;
      this.setStatus('CONNECTED');
      return true;
    }

    this.nativePortName = null;
    this.isReading = false;
    this.setStatus('ERROR', res.error || `Não foi possível abrir a porta ${portName}.`);
    return false;
  }

  /**
   * Abre a porta serial selecionada e inicia o loop contínuo de leitura
   */
  private async connectWithPort(targetPort: SerialPort): Promise<boolean> {
    if (this.isConnecting) return false;
    if (this.port === targetPort && this.status === 'CONNECTED' && this.isReading) {
      return true;
    }

    this.isConnecting = true;
    try {
      if (this.port && this.port !== targetPort) {
        this.isReading = false;
        await this.cleanupResources();
      }

      this.port = targetPort;
      this.bytesReceived = 0;
      this.lastRawFrame = '';
      this.lastDataTimestamp = 0;
      this.dispatchDiagnostic();

      // Se a porta já estiver aberta (ex: HMR ou reconexão), tenta fechar antes para aplicar o baudRate atual
      if (this.port.readable && !this.port.readable.locked) {
        try {
          await this.port.close();
        } catch {
          // Ignora caso não seja possível fechar agora
        }
      }

      try {
        await this.port.open({
          baudRate: this.baudRate,
          dataBits: 8,
          stopBits: 1,
          parity: 'none'
        });
      } catch (openErr: any) {
        const isAlreadyOpen =
          openErr?.name === 'InvalidStateError' ||
          String(openErr?.message || '').toLowerCase().includes('already open');

        if (isAlreadyOpen && this.port.readable && !this.port.readable.locked) {
          // Porta já está aberta e livre para leitura: segue diretamente para leitura
        } else if (isAlreadyOpen) {
          throw new Error('A porta serial já está aberta em uso. Recarregue a página (F5) ou reconecte o cabo USB.');
        } else {
          throw openErr;
        }
      }

      // Ativa sinais DTR/RTS exigidos por diversos adaptadores USB-Serial (CH340/FTDI/PL2303)
      try {
        await this.port.setSignals?.({ dataTerminalReady: true, requestToSend: true });
      } catch {
        // Alguns drivers ignoram setSignals; segue normalmente
      }

      this.setStatus('CONNECTED');
      this.startEnqPolling();
      this.startReadingLoop();
      return true;
    } catch (err: any) {
      console.error('Erro ao abrir porta serial da balança:', err);
      const msg = err?.message || 'Não foi possível estabelecer conexão com a porta serial.';
      await this.cleanupResources();
      this.setStatus('ERROR', msg);
      return false;
    } finally {
      this.isConnecting = false;
    }
  }

  /**
   * Envia comando ENQ (0x05) para balanças configuradas em modo sob demanda (Toledo/Filizola/UPX)
   */
  public async sendEnq(): Promise<void> {
    if (useNativeDesktopSerial()) {
      await window.cantaliceDesktop?.nativeSerial?.sendEnq();
      return;
    }
    if (!this.port?.writable || this.port.writable.locked) return;
    const writer = this.port.writable.getWriter();
    try {
      await writer.write(ENQ_BYTE);
    } catch {
      // Ignora falha pontual de escrita
    } finally {
      try {
        writer.releaseLock();
      } catch {
        // Ignora
      }
    }
  }

  private startEnqPolling() {
    this.stopEnqPolling();
    // Se a balança não enviar dados continuamente em 700ms, dispara ENQ (0x05) a cada 350ms
    this.enqIntervalId = setInterval(() => {
      if (!this.isReading || this.status !== 'CONNECTED') return;
      const elapsedSinceLastData = Date.now() - this.lastDataTimestamp;
      if (this.lastDataTimestamp === 0 || elapsedSinceLastData > 700) {
        this.sendEnq();
      }
    }, 350);
  }

  private stopEnqPolling() {
    if (this.enqIntervalId) {
      clearInterval(this.enqIntervalId);
      this.enqIntervalId = null;
    }
  }

  /**
   * Loop contínuo de leitura com TextDecoderStream e isolamento de frames
   */
  private async startReadingLoop() {
    if (!this.port || !this.port.readable) return;

    this.isReading = true;
    this.buffer = '';

    const textDecoder = new TextDecoderStream();
    this.readableStreamClosed = (this.port.readable as ReadableStream<BufferSource>).pipeTo(
      textDecoder.writable
    );
    this.reader = textDecoder.readable.getReader();

    try {
      while (this.isReading && this.reader) {
        const { value, done } = await this.reader.read();
        if (done) {
          break;
        }
        if (value) {
          this.processIncomingChunk(value);
        }
      }
    } catch (err: any) {
      if (this.isReading) {
        console.warn('Erro durante leitura do stream serial:', err);
        this.handlePortDisconnect('Comunicação com a balança foi interrompida.');
      }
    } finally {
      await this.cleanupResources();
    }
  }

  private formatRawForDiagnostic(raw: string): string {
    return raw
      .replace(/\x02/g, '<STX>')
      .replace(/\x03/g, '<ETX>')
      .replace(/\r/g, '<CR>')
      .replace(/\n/g, '<LF>')
      .slice(0, 60);
  }

  /**
   * Processa pedaços de texto recebidos da balança e segmenta frames por STX/ETX ou CR/LF
   */
  private processIncomingChunk(chunk: string) {
    this.bytesReceived += chunk.length;
    this.lastDataTimestamp = Date.now();
    this.buffer += chunk;

    if (this.buffer.length > 512) {
      this.buffer = this.buffer.slice(-128);
    }

    // 1. Tenta extrair pacotes delimitados por STX (\x02) -> ETX (\x03) / CR / LF
    let stxIndex = this.buffer.indexOf('\x02');
    while (stxIndex !== -1) {
      if (stxIndex > 0) {
        this.buffer = this.buffer.slice(stxIndex);
        stxIndex = 0;
      }

      let endIndex = this.buffer.indexOf('\x03', 1);
      if (endIndex === -1) {
        endIndex = this.findLineBreakIndex(this.buffer, 1);
      }

      if (endIndex === -1) {
        break;
      }

      const frame = this.buffer.slice(1, endIndex);
      this.buffer = this.buffer.slice(endIndex + 1);

      this.lastRawFrame = this.formatRawForDiagnostic(frame);
      this.dispatchDiagnostic();
      this.parseToledoP03Frame(frame);

      stxIndex = this.buffer.indexOf('\x02');
    }

    // 2. Fallback para balanças que enviam linhas simples terminadas em \r ou \n sem STX (\x02)
    if (this.buffer.indexOf('\x02') === -1) {
      let lineEnd = this.findLineBreakIndex(this.buffer, 0);
      while (lineEnd !== -1) {
        const line = this.buffer.slice(0, lineEnd);
        this.buffer = this.buffer.slice(lineEnd + 1);

        if (line.trim().length > 0) {
          this.lastRawFrame = this.formatRawForDiagnostic(line);
          this.dispatchDiagnostic();
          this.parseToledoP03Frame(line);
        }

        lineEnd = this.findLineBreakIndex(this.buffer, 0);
      }
    }
  }

  private findLineBreakIndex(text: string, fromIndex: number): number {
    const crIndex = text.indexOf('\r', fromIndex);
    const lfIndex = text.indexOf('\n', fromIndex);
    if (crIndex !== -1 && (lfIndex === -1 || crIndex < lfIndex)) {
      return crIndex;
    }
    return lfIndex;
  }

  /**
   * Parser flexível para protocolos Toledo P03 / UPX EA-20 / Filizola / Urano / Elgin
   */
  private parseToledoP03Frame(rawFrame: string) {
    const trimmed = rawFrame.trim();
    if (!trimmed) return;

    // 1. Detecção de flag de estabilidade explícita do protocolo
    let explicitStable: boolean | null = null;
    if (
      trimmed.startsWith('US') ||
      trimmed.includes(',US') ||
      trimmed.includes('OL') ||
      /\b[IO]\b/.test(trimmed) ||
      trimmed.startsWith('I')
    ) {
      explicitStable = false;
    } else if (
      trimmed.startsWith('ST') ||
      trimmed.includes(',ST') ||
      /\bS\b/.test(trimmed) ||
      trimmed.startsWith('S')
    ) {
      explicitStable = true;
    }

    // 2. Detecção de tara
    const hasTare = trimmed.includes('N') || trimmed.includes('T');

    // 3. Extração numérica do peso (aceita ponto ou vírgula decimal)
    const match = trimmed.match(/(\d+[.,]?\d*)/);
    if (!match) return;

    const numStr = match[1].replace(',', '.');
    let grams = 0;

    if (numStr.includes('.')) {
      grams = Math.round(parseFloat(numStr) * 1000);
    } else {
      grams = parseInt(numStr, 10);
    }

    if (Number.isNaN(grams)) return;

    // Sanitização e limites de balança comercial de balcão (0 a 30kg)
    grams = Math.max(0, Math.min(30000, grams));

    // 4. Estabilidade: se o protocolo não enviar flag explícita, considera estável imediatamente
    const isStable = explicitStable !== null ? explicitStable : true;

    this.dispatchReading({
      weightGrams: grams,
      isStable,
      hasTare,
      rawMessage: trimmed
    });
  }

  /**
   * Finaliza e desconecta a balança limpando streams e fechando a porta
   */
  public async disconnect(): Promise<void> {
    if (useNativeDesktopSerial()) {
      this.isReading = false;
      this.nativePortName = null;
      this.stopEnqPolling();
      await window.cantaliceDesktop?.nativeSerial?.disconnect();
      this.setStatus('DISCONNECTED');
      return;
    }
    this.isReading = false;
    this.stopEnqPolling();
    await this.cleanupResources();
    this.setStatus('DISCONNECTED');
  }

  private async cleanupResources() {
    this.stopEnqPolling();

    if (this.reader) {
      try {
        await this.reader.cancel();
      } catch {
        // Ignora erro ao cancelar reader
      }
      try {
        this.reader.releaseLock();
      } catch {
        // Ignora erro ao liberar lock
      }
      this.reader = null;
    }

    if (this.readableStreamClosed) {
      try {
        await this.readableStreamClosed;
      } catch {
        // Ignora encerramento de pipe
      }
      this.readableStreamClosed = null;
    }

    if (this.port) {
      try {
        await this.port.close();
      } catch (err) {
        console.warn('Porta serial já estava fechada ou erro ao fechar:', err);
      }
      this.port = null;
    }
  }

  private handlePortDisconnect(message: string) {
    this.isReading = false;
    this.cleanupResources().then(() => {
      this.setStatus('DISCONNECTED', message);
    });
  }
}

export const scaleSerialService = new ScaleSerialService();
