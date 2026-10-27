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
  forget?(): Promise<void>;
}

export interface SerialEvent extends Event {
  port: SerialPort;
}

export interface Serial {
  requestPort(options?: { filters?: Array<{ usbVendorId?: number; usbProductId?: number }> }): Promise<SerialPort>;
  getPorts(): Promise<SerialPort[]>;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

declare global {
  interface Navigator {
    serial?: Serial;
  }
}

type ReadingCallback = (reading: ScaleReading) => void;
type StatusCallback = (status: ScaleConnectionStatus, errorMsg?: string) => void;

class ScaleSerialService {
  private port: SerialPort | null = null;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private readableStreamClosed: Promise<void> | null = null;
  private isReading = false;
  private status: ScaleConnectionStatus = 'DISCONNECTED';
  private buffer = '';

  // Histórico de leituras para aferição de estabilidade temporal quando o protocolo não envia flag explícita
  private recentWeights: number[] = [];

  private readingCallbacks: Set<ReadingCallback> = new Set();
  private statusCallbacks: Set<StatusCallback> = new Set();

  constructor() {
    this.setupHardwareEventListeners();
  }

  /**
   * Verifica se o navegador atual suporta a Web Serial API
   */
  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator && !!navigator.serial;
  }

  /**
   * Registra listener para desconexão física de cabo USB
   */
  private setupHardwareEventListeners() {
    if (!this.isSupported() || !navigator.serial) return;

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

  public onReading(callback: ReadingCallback): () => void {
    this.readingCallbacks.add(callback);
    return () => this.readingCallbacks.delete(callback);
  }

  public onStatusChange(callback: StatusCallback): () => void {
    this.statusCallbacks.add(callback);
    return () => this.statusCallbacks.delete(callback);
  }

  private setStatus(newStatus: ScaleConnectionStatus, errorMsg?: string) {
    this.status = newStatus;
    this.statusCallbacks.forEach((cb) => cb(newStatus, errorMsg));
  }

  private dispatchReading(reading: ScaleReading) {
    this.readingCallbacks.forEach((cb) => cb(reading));
  }

  /**
   * Tenta auto-reconexão silenciosa com portas previamente autorizadas pelo usuário
   */
  public async initAutoConnect(): Promise<boolean> {
    if (!this.isSupported() || !navigator.serial) {
      this.setStatus('UNSUPPORTED');
      return false;
    }

    try {
      const ports = await navigator.serial.getPorts();
      if (ports.length > 0 && !this.port) {
        await this.connectWithPort(ports[0]);
        return true;
      }
    } catch (err) {
      console.warn('Auto-reconexão com balança serial não pôde ser concluída:', err);
    }

    this.setStatus('DISCONNECTED');
    return false;
  }

  /**
   * Solicita autorização de porta USB ao usuário via diálogo nativo do navegador
   */
  public async requestAndConnect(): Promise<boolean> {
    if (!this.isSupported() || !navigator.serial) {
      this.setStatus('UNSUPPORTED', 'Web Serial API não é suportada neste navegador.');
      return false;
    }

    try {
      this.setStatus('CONNECTING');
      const selectedPort = await navigator.serial.requestPort();
      return await this.connectWithPort(selectedPort);
    } catch (error: any) {
      if (error?.name === 'NotFoundError') {
        // Usuário cancelou a seleção da porta
        this.setStatus('DISCONNECTED');
        return false;
      }
      const msg = error?.message || 'Falha ao solicitar porta serial da balança.';
      this.setStatus('ERROR', msg);
      return false;
    }
  }

  /**
   * Abre a porta serial selecionada e inicia o loop contínuo de leitura
   */
  private async connectWithPort(targetPort: SerialPort): Promise<boolean> {
    try {
      this.port = targetPort;

      // Configuração padrão da indústria para Toledo P03 / UPX EA-20: 9600 8N1
      await this.port.open({
        baudRate: 9600,
        dataBits: 8,
        stopBits: 1,
        parity: 'none'
      });

      this.setStatus('CONNECTED');
      this.startReadingLoop();
      return true;
    } catch (err: any) {
      console.error('Erro ao abrir porta serial da balança:', err);
      const msg = err?.message || 'Não foi possível estabelecer conexão com a porta serial.';
      await this.cleanupResources();
      this.setStatus('ERROR', msg);
      return false;
    }
  }

  /**
   * Loop contínuo de leitura com TextDecoderStream e isolamento de frames Toledo P03/UPX
   */
  private async startReadingLoop() {
    if (!this.port || !this.port.readable) return;

    this.isReading = true;
    this.buffer = '';
    this.recentWeights = [];

    const textDecoder = new TextDecoderStream();
    this.readableStreamClosed = (this.port.readable as ReadableStream<BufferSource>).pipeTo(textDecoder.writable);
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
      // Se não foi cancelamento intencional, relata o erro
      if (this.isReading) {
        console.warn('Erro durante leitura do stream serial:', err);
        this.handlePortDisconnect('Comunicação com a balança foi interrompida.');
      }
    } finally {
      await this.cleanupResources();
    }
  }

  /**
   * Processa pedaços de texto recebidos da balança e segmenta frames por STX/ETX
   */
  private processIncomingChunk(chunk: string) {
    this.buffer += chunk;

    // Proteção contra estouro de buffer se a balança estiver emitindo ruído sem delimitadores
    if (this.buffer.length > 512) {
      this.buffer = this.buffer.slice(-128);
    }

    // Procura por pacotes delimitados por STX (\x02) e ETX (\x03) ou STX e \r/\n
    let stxIndex = this.buffer.indexOf('\x02');

    while (stxIndex !== -1) {
      // Descarta qualquer resíduo antes do STX
      if (stxIndex > 0) {
        this.buffer = this.buffer.slice(stxIndex);
        stxIndex = 0;
      }

      // Procura fim do pacote: ETX (\x03), \r ou \n
      let endIndex = this.buffer.indexOf('\x03', 1);
      if (endIndex === -1) {
        const crIndex = this.buffer.indexOf('\r', 1);
        const lfIndex = this.buffer.indexOf('\n', 1);
        if (crIndex !== -1 && (lfIndex === -1 || crIndex < lfIndex)) {
          endIndex = crIndex;
        } else if (lfIndex !== -1) {
          endIndex = lfIndex;
        }
      }

      if (endIndex === -1) {
        // Pacote ainda não está completo no buffer, aguarda mais dados
        break;
      }

      const frame = this.buffer.slice(1, endIndex);
      this.buffer = this.buffer.slice(endIndex + 1);

      this.parseToledoP03Frame(frame);

      stxIndex = this.buffer.indexOf('\x02');
    }
  }

  /**
   * Parser estrito do protocolo Toledo P03 / UPX EA-20
   * Formatos comuns:
   *  - "00350" (5 dígitos inteiros: 00350 = 350g, 01250 = 1250g)
   *  - "00.350" (com ponto decimal: 0.350 kg = 350g)
   *  - "S 00350" ou "I 00350" (com indicador de estabilidade 'S' estável / 'I' instável)
   *  - "N 00350" (peso líquido) / "B 00350" (peso bruto)
   */
  private parseToledoP03Frame(rawFrame: string) {
    const trimmed = rawFrame.trim();
    if (!trimmed) return;

    // 1. Detecção de flag de estabilidade explícita do protocolo
    let explicitStable: boolean | null = null;
    if (trimmed.includes('I') || trimmed.includes('O')) {
      explicitStable = false; // Instável / Oscilando
    } else if (trimmed.includes('S')) {
      explicitStable = true;  // Estável
    }

    // 2. Detecção de tara
    const hasTare = trimmed.includes('N') || trimmed.includes('T');

    // 3. Extração numérica do peso
    // Busca sequência de dígitos com ou sem ponto decimal
    const match = trimmed.match(/(\d+\.?\d*)/);
    if (!match) return;

    const numStr = match[1];
    let grams = 0;

    if (numStr.includes('.')) {
      // Se veio em kg com ponto decimal (ex: "0.350")
      grams = Math.round(parseFloat(numStr) * 1000);
    } else if (numStr.length >= 5) {
      // Padrão Toledo P03 (5 dígitos com 3 casas decimais implícitas: "00350" -> 350g)
      grams = parseInt(numStr, 10);
    } else {
      grams = parseInt(numStr, 10);
    }

    // Sanitização e limites de balança comercial de balcão (0 a 30kg)
    grams = Math.max(0, Math.min(30000, grams));

    // 4. Aferição de estabilidade temporal (caso a balança não envie flag 'S'/'I')
    this.recentWeights.push(grams);
    if (this.recentWeights.length > 5) {
      this.recentWeights.shift();
    }

    let isStable = explicitStable !== null ? explicitStable : false;
    if (explicitStable === null) {
      // Considera estável se as últimas 4 leituras forem idênticas (ou variação <= 2g)
      if (this.recentWeights.length >= 4) {
        const min = Math.min(...this.recentWeights);
        const max = Math.max(...this.recentWeights);
        isStable = max - min <= 2;
      }
    }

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
    this.isReading = false;
    await this.cleanupResources();
    this.setStatus('DISCONNECTED');
  }

  private async cleanupResources() {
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
    this.cleanupResources().then(() => {
      this.setStatus('DISCONNECTED', message);
    });
  }
}

export const scaleSerialService = new ScaleSerialService();
