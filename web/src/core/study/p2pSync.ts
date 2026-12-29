import { MqttWsClient } from './mqttWs.js';
import type {
  EnvelopeSender,
  SyncDeviceInfo,
  SyncEnvelope,
  SyncTransportMode,
} from './sync.js';

export const DEFAULT_SIGNALING_BROKERS = [
  'wss://public:public@public.cloud.shiftr.io',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
] as const;

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.miwifi.com:3478' },
  { urls: 'stun:stun.qq.com:3478' },
  { urls: 'stun:stun.chat.bilibili.com:3478' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
];

export type P2PSyncStatus =
  | 'idle'
  | 'signaling'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'error';

export interface P2PSyncSnapshot {
  status: P2PSyncStatus;
  role: 'host' | 'joiner' | null;
  code: string | null;
  peer: SyncDeviceInfo | null;
  transportMode: SyncTransportMode | null;
  error: string | null;
}

export interface ChunkFrame {
  t: 'chunk';
  id: string;
  seq: number;
  total: number;
  data: string;
}

type WireDataPacket = ChunkFrame | { t: 'bye' };

interface SignalMessageBase {
  from: string;
  to?: string;
}

type SignalMessage =
  | (SignalMessageBase & {
      kind: 'join';
      deviceName: string;
      platform: SyncDeviceInfo['platform'];
      ecdhPub: JsonWebKey;
    })
  | (SignalMessageBase & {
      kind: 'offer';
      deviceName: string;
      platform: SyncDeviceInfo['platform'];
      ecdhPub: JsonWebKey;
      sdp: RTCSessionDescriptionInit | null;
    })
  | (SignalMessageBase & {
      kind: 'answer';
      sdp: RTCSessionDescriptionInit;
    })
  | (SignalMessageBase & {
      kind: 'ice';
      candidate: RTCIceCandidateInit;
    })
  | (SignalMessageBase & {
      kind: 'relay_ready';
    })
  | (SignalMessageBase & {
      kind: 'bye';
    });

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function generatePairingCode(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return String(arr[0] % 1_000_000).padStart(6, '0');
  }
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
}

export function normalizePairingCode(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  return digits.length === 6 ? digits : null;
}

export function formatPairingCode(code: string): string {
  const digits = code.replace(/\D/g, '').slice(0, 6);
  if (digits.length <= 3) return digits;
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export function detectLocalDevice(isDesktopRuntime = false): {
  name: string;
  platform: SyncDeviceInfo['platform'];
} {
  if (isDesktopRuntime) {
    return { name: 'Windows PC', platform: 'windows' };
  }
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return { name: 'Android', platform: 'android' };
    if (/Windows/i.test(ua)) return { name: 'Windows Web', platform: 'web' };
    if (/Mac OS|Macintosh/i.test(ua)) return { name: 'Mac Web', platform: 'web' };
    if (/iPhone|iPad/i.test(ua)) return { name: 'iOS Web', platform: 'web' };
  }
  return { name: 'ge-fēra Web', platform: 'web' };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 8192;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('当前环境不支持端到端加密（请通过 HTTPS 或客户端打开）');
  }
  return subtle;
}

export interface RoomCrypto {
  topicSignal: string;
  topicData: string;
  roomKey: CryptoKey;
}

export async function deriveRoomCrypto(code: string): Promise<RoomCrypto> {
  const normalized = normalizePairingCode(code);
  if (!normalized) {
    throw new Error('配对码须为 6 位数字');
  }
  const subtle = getSubtleCrypto();
  const topicDigest = new Uint8Array(
    await subtle.digest('SHA-256', textEncoder.encode(`ge-fera:topic:v1:${normalized}`))
  );
  const keyDigest = await subtle.digest(
    'SHA-256',
    textEncoder.encode(`ge-fera:roomkey:v1:${normalized}`)
  );
  const roomKey = await subtle.importKey('raw', keyDigest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
  const roomHash = bytesToHex(topicDigest).slice(0, 16);
  return {
    topicSignal: `gf1/${roomHash}/s`,
    topicData: `gf1/${roomHash}/d`,
    roomKey,
  };
}

export async function generateEcdhKeyPair(): Promise<{
  publicJwk: JsonWebKey;
  privateKey: CryptoKey;
}> {
  const subtle = getSubtleCrypto();
  const pair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
  const publicJwk = await subtle.exportKey('jwk', pair.publicKey);
  return { publicJwk, privateKey: pair.privateKey };
}

export async function deriveEcdhSessionKey(
  privateKey: CryptoKey,
  peerPublicJwk: JsonWebKey
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const peerPub = await subtle.importKey(
    'jwk',
    peerPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return subtle.deriveKey(
    { name: 'ECDH', public: peerPub },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptJson(key: CryptoKey, value: unknown): Promise<string> {
  const subtle = getSubtleCrypto();
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const plaintext = textEncoder.encode(JSON.stringify(value));
  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  const cipherBytes = new Uint8Array(cipherBuf);
  const combined = new Uint8Array(iv.length + cipherBytes.length);
  combined.set(iv, 0);
  combined.set(cipherBytes, iv.length);
  return bytesToBase64(combined);
}

export async function decryptJson<T>(key: CryptoKey, encoded: string): Promise<T | null> {
  try {
    const subtle = getSubtleCrypto();
    const combined = base64ToBytes(encoded.trim());
    if (combined.length < 28) return null; // 12-byte IV + 16-byte GCM tag minimum
    const iv = combined.subarray(0, 12);
    const ciphertext = combined.subarray(12);
    const plainBuf = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return JSON.parse(textDecoder.decode(plainBuf)) as T;
  } catch {
    return null;
  }
}

export function splitIntoChunkFrames(
  payload: string,
  chunkSize = 15_000,
  frameId = `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
): ChunkFrame[] {
  const total = Math.max(1, Math.ceil(payload.length / chunkSize));
  const frames: ChunkFrame[] = [];
  for (let seq = 0; seq < total; seq += 1) {
    frames.push({
      t: 'chunk',
      id: frameId,
      seq,
      total,
      data: payload.slice(seq * chunkSize, (seq + 1) * chunkSize),
    });
  }
  return frames;
}

export class FrameReassembler {
  private readonly buckets = new Map<
    string,
    { total: number; parts: Map<number, string>; createdAt: number }
  >();

  push(frame: ChunkFrame): string | null {
    if (frame.total <= 0 || frame.seq < 0 || frame.seq >= frame.total) return null;
    this.pruneExpired();
    let bucket = this.buckets.get(frame.id);
    if (!bucket) {
      bucket = { total: frame.total, parts: new Map(), createdAt: Date.now() };
      this.buckets.set(frame.id, bucket);
    }
    bucket.parts.set(frame.seq, frame.data);
    if (bucket.parts.size < bucket.total) return null;

    const chunks: string[] = [];
    for (let i = 0; i < bucket.total; i += 1) {
      const part = bucket.parts.get(i);
      if (part === undefined) return null;
      chunks.push(part);
    }
    this.buckets.delete(frame.id);
    return chunks.join('');
  }

  clear(): void {
    this.buckets.clear();
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, b] of this.buckets.entries()) {
      if (now - b.createdAt > 60_000) {
        this.buckets.delete(id);
      }
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface P2PCodeSyncClientOptions {
  deviceName: string;
  platform: SyncDeviceInfo['platform'];
  brokers?: readonly string[];
  iceServers?: RTCIceServer[];
  p2pFallbackMs?: number;
  WebSocketImpl?: typeof WebSocket;
  onStatusChange?: (snapshot: P2PSyncSnapshot) => void;
  onEnvelope?: (envelope: SyncEnvelope) => void;
}

/**
 * Zero-server, 6-digit cross-network direct sync client.
 * - End-to-end encrypted signaling over public WSS MQTT brokers (auto-failover).
 * - Primary data channel: WebRTC RTCDataChannel P2P with China-optimized + global STUN servers.
 * - Automatic NAT fallback: ECDH P-256 AES-256-GCM encrypted relay if strict symmetric NAT blocks UDP.
 */
export class P2PCodeSyncClient implements EnvelopeSender {
  private readonly peerId = `p_${Math.random().toString(36).slice(2, 10)}`;
  private readonly deviceName: string;
  private readonly platform: SyncDeviceInfo['platform'];
  private readonly brokers: readonly string[];
  private readonly iceServers: RTCIceServer[];
  private readonly p2pFallbackMs: number;
  private readonly WebSocketImpl?: typeof WebSocket;

  private statusListeners = new Set<(snapshot: P2PSyncSnapshot) => void>();
  private envelopeListeners = new Set<(envelope: SyncEnvelope) => void>();

  private snapshot: P2PSyncSnapshot = {
    status: 'idle',
    role: null,
    code: null,
    peer: null,
    transportMode: null,
    error: null,
  };

  private sessionEpoch = 0;
  private mqtt: MqttWsClient | null = null;
  private roomCrypto: RoomCrypto | null = null;
  private ecdhPair: { publicJwk: JsonWebKey; privateKey: CryptoKey } | null = null;
  private sessionKey: CryptoKey | null = null;
  private remotePeerId: string | null = null;
  private lastOfferPayload: SignalMessage | null = null;

  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private remoteDescSet = false;
  private pendingIce: RTCIceCandidateInit[] = [];
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private connectWaiter: {
    resolve: (peer: SyncDeviceInfo) => void;
    reject: (err: Error) => void;
  } | null = null;

  private readonly reassembler = new FrameReassembler();

  constructor(options: P2PCodeSyncClientOptions) {
    this.deviceName = options.deviceName;
    this.platform = options.platform;
    this.brokers = options.brokers ?? DEFAULT_SIGNALING_BROKERS;
    this.iceServers = options.iceServers ?? DEFAULT_ICE_SERVERS;
    this.p2pFallbackMs = options.p2pFallbackMs ?? 5200;
    this.WebSocketImpl = options.WebSocketImpl;
    if (options.onStatusChange) this.statusListeners.add(options.onStatusChange);
    if (options.onEnvelope) this.envelopeListeners.add(options.onEnvelope);
  }

  getSnapshot(): P2PSyncSnapshot {
    return this.snapshot;
  }

  subscribeStatus(cb: (snapshot: P2PSyncSnapshot) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.snapshot);
    return () => this.statusListeners.delete(cb);
  }

  subscribeEnvelope(cb: (envelope: SyncEnvelope) => void): () => void {
    this.envelopeListeners.add(cb);
    return () => this.envelopeListeners.delete(cb);
  }

  private emitStatus(patch: Partial<P2PSyncSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const cb of this.statusListeners) {
      cb(this.snapshot);
    }
  }

  async startHosting(customCode?: string): Promise<string> {
    this.cleanupInternal();
    const epoch = ++this.sessionEpoch;
    const code = normalizePairingCode(customCode ?? '') ?? generatePairingCode();

    this.emitStatus({
      status: 'signaling',
      role: 'host',
      code,
      peer: null,
      transportMode: null,
      error: null,
    });

    try {
      const cryptoCtx = await deriveRoomCrypto(code);
      const ecdhPair = await generateEcdhKeyPair();
      if (epoch !== this.sessionEpoch) return code;

      this.roomCrypto = cryptoCtx;
      this.ecdhPair = ecdhPair;

      const mqtt = await this.connectFirstAvailableBroker(cryptoCtx, epoch);
      if (epoch !== this.sessionEpoch) {
        mqtt.close();
        return code;
      }

      this.mqtt = mqtt;
      this.bindMqttListeners(mqtt, cryptoCtx, epoch);

      this.emitStatus({
        status: 'waiting',
        role: 'host',
        code,
        peer: null,
        transportMode: null,
        error: null,
      });
      return code;
    } catch (err) {
      if (epoch === this.sessionEpoch) {
        this.emitStatus({
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
      throw err;
    }
  }

  async joinWithCode(rawCode: string): Promise<SyncDeviceInfo> {
    const code = normalizePairingCode(rawCode);
    if (!code) {
      throw new Error('请输入完整的 6 位数字配对码');
    }

    this.cleanupInternal();
    const epoch = ++this.sessionEpoch;

    this.emitStatus({
      status: 'connecting',
      role: 'joiner',
      code,
      peer: null,
      transportMode: null,
      error: null,
    });

    try {
      const cryptoCtx = await deriveRoomCrypto(code);
      const ecdhPair = await generateEcdhKeyPair();
      if (epoch !== this.sessionEpoch) {
        throw new Error('连接已取消');
      }

      this.roomCrypto = cryptoCtx;
      this.ecdhPair = ecdhPair;

      let connectedBroker = false;
      let lastBrokerErr: Error | null = null;

      for (const brokerUrl of this.brokers) {
        if (epoch !== this.sessionEpoch) {
          throw new Error('连接已取消');
        }

        const candidate = new MqttWsClient({
          url: brokerUrl,
          connectTimeoutMs: 4500,
          WebSocketImpl: this.WebSocketImpl,
        });
        try {
          await candidate.connect();
          await candidate.subscribe(cryptoCtx.topicSignal);
          await candidate.subscribe(cryptoCtx.topicData);
        } catch (err) {
          lastBrokerErr = err instanceof Error ? err : new Error(String(err));
          candidate.close();
          continue;
        }

        connectedBroker = true;
        this.mqtt = candidate;
        this.bindMqttListeners(candidate, cryptoCtx, epoch);

        // Send encrypted join request with retries while waiting for host offer on this broker
        const offerReceived = await this.requestJoinAndWaitOffer(candidate, cryptoCtx, ecdhPair.publicJwk, epoch);
        if (epoch !== this.sessionEpoch) {
          candidate.close();
          throw new Error('连接已取消');
        }

        if (offerReceived) {
          // Offer received & answer sent — wait until P2P or E2EE relay activates
          return await new Promise<SyncDeviceInfo>((resolve, reject) => {
            if (this.snapshot.status === 'connected' && this.snapshot.peer) {
              resolve(this.snapshot.peer);
              return;
            }
            const guardTimer = setTimeout(() => {
              if (this.connectWaiter) {
                this.connectWaiter = null;
                reject(new Error('建立加密通道超时，请重试'));
              }
            }, this.p2pFallbackMs + 5000);
            this.connectWaiter = {
              resolve: (peer) => {
                clearTimeout(guardTimer);
                resolve(peer);
              },
              reject: (err) => {
                clearTimeout(guardTimer);
                reject(err);
              },
            };
          });
        }

        // No host answered on this broker — close and try next broker
        this.mqtt = null;
        candidate.close();
      }

      const errMsg = connectedBroker
        ? '未找到该配对码对应的设备，请确认对方已打开跨端直连'
        : `无法连接信令服务：${lastBrokerErr?.message ?? '请检查网络'}`;
      this.emitStatus({ status: 'error', error: errMsg });
      throw new Error(errMsg);
    } catch (err) {
      if (epoch === this.sessionEpoch && this.snapshot.status !== 'error') {
        this.emitStatus({
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
      throw err;
    }
  }

  async sendEnvelope(
    envelope: SyncEnvelope
  ): Promise<{ ok: boolean; queued?: boolean; error?: string }> {
    if (this.snapshot.status !== 'connected') {
      return { ok: false, queued: true, error: '尚未连接对端设备' };
    }

    const serialized = JSON.stringify(envelope);

    // Path 1: Direct WebRTC DataChannel (fastest, zero broker bandwidth)
    if (this.dc && this.dc.readyState === 'open') {
      try {
        const frames = splitIntoChunkFrames(serialized, 15_000);
        for (const frame of frames) {
          if (!this.dc || this.dc.readyState !== 'open') {
            throw new Error('直连通道已断开');
          }
          // Backpressure guard so large images never overflow WebRTC SCTP buffer
          let spins = 0;
          while (this.dc.bufferedAmount > 262_144 && spins < 100) {
            await delay(15);
            spins += 1;
          }
          this.dc.send(JSON.stringify(frame));
        }
        return { ok: true };
      } catch (err) {
        // If P2P channel broke while relay is still alive, fall back transparently below
        if (!this.mqtt?.isOpen || !this.sessionKey || !this.roomCrypto) {
          return {
            ok: false,
            queued: true,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }
    }

    // Path 2: E2EE Encrypted Relay over WSS (ECDH P-256 AES-256-GCM)
    if (this.mqtt?.isOpen && this.sessionKey && this.roomCrypto) {
      try {
        const frames = splitIntoChunkFrames(serialized, 10_000);
        for (let i = 0; i < frames.length; i += 1) {
          const encrypted = await encryptJson(this.sessionKey, {
            from: this.peerId,
            frame: frames[i],
          });
          this.mqtt.publish(this.roomCrypto.topicData, encrypted);
          if (i + 1 < frames.length) {
            await delay(35);
          }
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          queued: true,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    return { ok: false, queued: true, error: '连接通道未就绪' };
  }

  async disconnect(): Promise<void> {
    // Send encrypted bye BEFORE tearing down channels so peer immediately detects disconnect
    try {
      if (this.dc && this.dc.readyState === 'open') {
        this.dc.send(JSON.stringify({ t: 'bye' } satisfies WireDataPacket));
      }
    } catch {
      // ignore
    }
    if (this.mqtt?.isOpen && this.roomCrypto && this.remotePeerId) {
      try {
        const enc = await encryptJson(this.roomCrypto.roomKey, {
          from: this.peerId,
          to: this.remotePeerId,
          kind: 'bye',
        } satisfies SignalMessage);
        this.mqtt.publish(this.roomCrypto.topicSignal, enc);
      } catch {
        // ignore
      }
    }
    this.cleanupInternal();
    this.emitStatus({
      status: 'idle',
      role: null,
      code: null,
      peer: null,
      transportMode: null,
      error: null,
    });
  }

  private async connectFirstAvailableBroker(
    cryptoCtx: RoomCrypto,
    epoch: number
  ): Promise<MqttWsClient> {
    let lastError: Error | null = null;
    for (const url of this.brokers) {
      if (epoch !== this.sessionEpoch) throw new Error('已取消');
      const client = new MqttWsClient({
        url,
        connectTimeoutMs: 4800,
        WebSocketImpl: this.WebSocketImpl,
      });
      try {
        await client.connect();
        await client.subscribe(cryptoCtx.topicSignal);
        await client.subscribe(cryptoCtx.topicData);
        return client;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        client.close();
      }
    }
    throw new Error(`信令服务不可达：${lastError?.message ?? '请检查网络连接'}`);
  }

  private async requestJoinAndWaitOffer(
    mqtt: MqttWsClient,
    cryptoCtx: RoomCrypto,
    ecdhPub: JsonWebKey,
    epoch: number
  ): Promise<boolean> {
    const sendJoin = async () => {
      if (!mqtt.isOpen || epoch !== this.sessionEpoch || this.remotePeerId) return;
      const encrypted = await encryptJson(cryptoCtx.roomKey, {
        from: this.peerId,
        kind: 'join',
        deviceName: this.deviceName,
        platform: this.platform,
        ecdhPub,
      } satisfies SignalMessage);
      mqtt.publish(cryptoCtx.topicSignal, encrypted);
    };

    await sendJoin();
    const deadline = Date.now() + 4200;
    let nextRetry = Date.now() + 1350;

    while (Date.now() < deadline) {
      if (epoch !== this.sessionEpoch) return false;
      if (this.remotePeerId) return true;
      if (Date.now() >= nextRetry) {
        nextRetry = Date.now() + 1350;
        await sendJoin();
      }
      await delay(80);
    }
    return Boolean(this.remotePeerId);
  }

  private bindMqttListeners(
    mqtt: MqttWsClient,
    cryptoCtx: RoomCrypto,
    epoch: number
  ): void {
    mqtt.onMessage((msg) => {
      if (epoch !== this.sessionEpoch) return;
      const rawText = textDecoder.decode(msg.payload);
      if (msg.topic === cryptoCtx.topicSignal) {
        void this.handleSignalRaw(rawText, cryptoCtx, epoch);
      } else if (msg.topic === cryptoCtx.topicData) {
        void this.handleRelayDataRaw(rawText, epoch);
      }
    });

    mqtt.onClose(() => {
      if (epoch !== this.sessionEpoch) return;
      // If direct P2P DataChannel is already open, losing signaling broker does NOT break sync!
      if (this.dc && this.dc.readyState === 'open') return;
      if (this.snapshot.status === 'connected' && this.snapshot.transportMode === 'relay') {
        this.cleanupInternal();
        this.emitStatus({
          status: 'idle',
          role: null,
          code: null,
          peer: null,
          transportMode: null,
          error: null,
        });
      }
    });
  }

  private async sendSignal(msg: SignalMessage): Promise<void> {
    if (!this.mqtt?.isOpen || !this.roomCrypto) return;
    const encrypted = await encryptJson(this.roomCrypto.roomKey, msg);
    this.mqtt.publish(this.roomCrypto.topicSignal, encrypted);
  }

  private async handleSignalRaw(
    encoded: string,
    cryptoCtx: RoomCrypto,
    epoch: number
  ): Promise<void> {
    const msg = await decryptJson<SignalMessage>(cryptoCtx.roomKey, encoded);
    if (!msg || msg.from === this.peerId || epoch !== this.sessionEpoch) return;
    if (msg.to && msg.to !== this.peerId) return;

    if (msg.kind === 'join' && this.snapshot.role === 'host') {
      await this.handleHostReceiveJoin(msg, epoch);
      return;
    }

    if (msg.kind === 'offer' && this.snapshot.role === 'joiner') {
      await this.handleJoinerReceiveOffer(msg, epoch);
      return;
    }

    if (msg.kind === 'answer' && this.snapshot.role === 'host' && msg.from === this.remotePeerId) {
      if (this.pc && !this.remoteDescSet) {
        try {
          await this.pc.setRemoteDescription(msg.sdp);
          this.remoteDescSet = true;
          await this.flushPendingIce();
        } catch {
          // fallback timer will switch to E2EE relay automatically
        }
      }
      return;
    }

    if (msg.kind === 'ice' && msg.from === this.remotePeerId) {
      if (this.pc && this.remoteDescSet) {
        try {
          await this.pc.addIceCandidate(msg.candidate);
        } catch {
          // ignore stale candidate
        }
      } else {
        this.pendingIce.push(msg.candidate);
      }
      return;
    }

    if (msg.kind === 'relay_ready' && msg.from === this.remotePeerId) {
      this.activateTransportMode('relay');
      return;
    }

    if (msg.kind === 'bye' && msg.from === this.remotePeerId) {
      this.handlePeerDisconnected();
    }
  }

  private async handleHostReceiveJoin(
    msg: Extract<SignalMessage, { kind: 'join' }>,
    epoch: number
  ): Promise<void> {
    if (!this.ecdhPair) return;

    // Duplicate join retry from the same joiner during handshake -> re-send cached offer
    if (this.remotePeerId === msg.from && this.lastOfferPayload) {
      if (this.snapshot.status === 'connecting') {
        await this.sendSignal(this.lastOfferPayload);
      }
      return;
    }

    // Already paired with another peer
    if (this.remotePeerId && this.remotePeerId !== msg.from) return;

    this.remotePeerId = msg.from;
    this.sessionKey = await deriveEcdhSessionKey(this.ecdhPair.privateKey, msg.ecdhPub);
    if (epoch !== this.sessionEpoch) return;

    const peer: SyncDeviceInfo = {
      id: msg.from,
      name: msg.deviceName || 'Peer Device',
      platform: msg.platform || 'web',
      transport: 'p2p_code',
    };
    this.emitStatus({ status: 'connecting', peer });

    let offerSdp: RTCSessionDescriptionInit | null = null;
    if (typeof RTCPeerConnection !== 'undefined') {
      try {
        const pc = this.createPeerConnection(msg.from, epoch);
        const dc = pc.createDataChannel('ge-fera-sync', { ordered: true });
        this.bindDataChannel(dc, epoch);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        offerSdp = pc.localDescription ?? offer;
      } catch {
        offerSdp = null;
      }
    }

    const offerMsg: SignalMessage = {
      from: this.peerId,
      to: msg.from,
      kind: 'offer',
      deviceName: this.deviceName,
      platform: this.platform,
      ecdhPub: this.ecdhPair.publicJwk,
      sdp: offerSdp,
    };
    this.lastOfferPayload = offerMsg;
    await this.sendSignal(offerMsg);

    if (!offerSdp) {
      await this.sendSignal({ from: this.peerId, to: msg.from, kind: 'relay_ready' });
      this.activateTransportMode('relay');
    } else {
      this.scheduleRelayFallback(epoch, this.p2pFallbackMs);
    }
  }

  private async handleJoinerReceiveOffer(
    msg: Extract<SignalMessage, { kind: 'offer' }>,
    epoch: number
  ): Promise<void> {
    if (!this.ecdhPair) return;
    // Ignore duplicate offers once handshake started
    if (this.remotePeerId) return;

    this.remotePeerId = msg.from;
    this.sessionKey = await deriveEcdhSessionKey(this.ecdhPair.privateKey, msg.ecdhPub);
    if (epoch !== this.sessionEpoch) return;

    const peer: SyncDeviceInfo = {
      id: msg.from,
      name: msg.deviceName || 'Peer Device',
      platform: msg.platform || 'web',
      transport: 'p2p_code',
    };
    this.emitStatus({ status: 'connecting', peer });

    if (!msg.sdp || typeof RTCPeerConnection === 'undefined') {
      await this.sendSignal({ from: this.peerId, to: msg.from, kind: 'relay_ready' });
      this.activateTransportMode('relay');
      return;
    }

    try {
      const pc = this.createPeerConnection(msg.from, epoch);
      pc.ondatachannel = (event) => {
        if (epoch !== this.sessionEpoch) return;
        this.bindDataChannel(event.channel, epoch);
      };

      await pc.setRemoteDescription(msg.sdp);
      this.remoteDescSet = true;
      await this.flushPendingIce();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this.sendSignal({
        from: this.peerId,
        to: msg.from,
        kind: 'answer',
        sdp: pc.localDescription ?? answer,
      });

      this.scheduleRelayFallback(epoch, this.p2pFallbackMs + 600);
    } catch {
      await this.sendSignal({ from: this.peerId, to: msg.from, kind: 'relay_ready' });
      this.activateTransportMode('relay');
    }
  }

  private createPeerConnection(remoteId: string, epoch: number): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this.remoteDescSet = false;
    this.pendingIce = [];

    pc.onicecandidate = (event) => {
      if (epoch !== this.sessionEpoch || !event.candidate) return;
      void this.sendSignal({
        from: this.peerId,
        to: remoteId,
        kind: 'ice',
        candidate: event.candidate.toJSON(),
      });
    };

    pc.oniceconnectionstatechange = () => {
      if (epoch !== this.sessionEpoch) return;
      if (pc.iceConnectionState === 'failed') {
        if (this.snapshot.transportMode !== 'p2p' && this.mqtt?.isOpen && this.sessionKey) {
          void this.sendSignal({ from: this.peerId, to: remoteId, kind: 'relay_ready' });
          this.activateTransportMode('relay');
        }
      }
    };

    return pc;
  }

  private bindDataChannel(dc: RTCDataChannel, epoch: number): void {
    this.dc = dc;

    dc.onopen = () => {
      if (epoch !== this.sessionEpoch) return;
      this.clearFallbackTimer();
      this.activateTransportMode('p2p');
    };

    dc.onmessage = (event) => {
      if (epoch !== this.sessionEpoch) return;
      if (typeof event.data !== 'string') return;
      this.handleDataPacketString(event.data);
    };

    dc.onclose = () => {
      if (epoch !== this.sessionEpoch) return;
      if (this.snapshot.status === 'connected' && this.snapshot.transportMode === 'p2p') {
        this.handlePeerDisconnected();
      }
    };
  }

  private async flushPendingIce(): Promise<void> {
    if (!this.pc || !this.remoteDescSet) return;
    const queued = this.pendingIce.splice(0, this.pendingIce.length);
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(candidate);
      } catch {
        // ignore stale candidate
      }
    }
  }

  private scheduleRelayFallback(epoch: number, delayMs: number): void {
    this.clearFallbackTimer();
    this.fallbackTimer = setTimeout(() => {
      if (epoch !== this.sessionEpoch) return;
      if (this.dc && this.dc.readyState === 'open') return;
      if (this.mqtt?.isOpen && this.sessionKey && this.remotePeerId) {
        void this.sendSignal({
          from: this.peerId,
          to: this.remotePeerId,
          kind: 'relay_ready',
        });
        this.activateTransportMode('relay');
      }
    }, delayMs);
  }

  private clearFallbackTimer(): void {
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private activateTransportMode(mode: SyncTransportMode): void {
    // Never downgrade an open P2P direct connection to relay
    if (this.snapshot.status === 'connected' && this.snapshot.transportMode === 'p2p' && mode === 'relay') {
      return;
    }
    const basePeer = this.snapshot.peer ?? {
      id: this.remotePeerId ?? 'peer',
      name: 'Peer Device',
      platform: 'web' as const,
      transport: 'p2p_code' as const,
    };
    const peer: SyncDeviceInfo = { ...basePeer, mode };
    this.emitStatus({
      status: 'connected',
      peer,
      transportMode: mode,
      error: null,
    });
    if (this.connectWaiter) {
      const w = this.connectWaiter;
      this.connectWaiter = null;
      w.resolve(peer);
    }
  }

  private async handleRelayDataRaw(encoded: string, epoch: number): Promise<void> {
    if (!this.sessionKey || epoch !== this.sessionEpoch) return;
    const packet = await decryptJson<{ from: string; frame: WireDataPacket }>(
      this.sessionKey,
      encoded
    );
    if (!packet || packet.from === this.peerId) return;
    this.handleWireDataPacket(packet.frame);
  }

  private handleDataPacketString(raw: string): void {
    try {
      const packet = JSON.parse(raw) as WireDataPacket;
      this.handleWireDataPacket(packet);
    } catch {
      // ignore malformed frame
    }
  }

  private handleWireDataPacket(packet: WireDataPacket): void {
    if (packet.t === 'bye') {
      this.handlePeerDisconnected();
      return;
    }
    if (packet.t === 'chunk') {
      const assembled = this.reassembler.push(packet);
      if (!assembled) return;
      try {
        const envelope = JSON.parse(assembled) as SyncEnvelope;
        if (envelope && envelope.kind) {
          for (const cb of this.envelopeListeners) {
            cb(envelope);
          }
        }
      } catch {
        // ignore corrupted envelope JSON
      }
    }
  }

  private handlePeerDisconnected(): void {
    this.cleanupInternal();
    this.emitStatus({
      status: 'idle',
      role: null,
      code: null,
      peer: null,
      transportMode: null,
      error: null,
    });
  }

  private cleanupInternal(): void {
    this.sessionEpoch += 1;
    this.clearFallbackTimer();
    this.reassembler.clear();

    if (this.connectWaiter) {
      const w = this.connectWaiter;
      this.connectWaiter = null;
      w.reject(new Error('连接已断开'));
    }

    const dc = this.dc;
    this.dc = null;
    if (dc) {
      dc.onopen = null;
      dc.onmessage = null;
      dc.onclose = null;
      try {
        dc.close();
      } catch {
        // ignore
      }
    }

    const pc = this.pc;
    this.pc = null;
    if (pc) {
      pc.onicecandidate = null;
      pc.ondatachannel = null;
      pc.oniceconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // ignore
      }
    }

    const mqtt = this.mqtt;
    this.mqtt = null;
    if (mqtt) {
      mqtt.close();
    }

    this.roomCrypto = null;
    this.ecdhPair = null;
    this.sessionKey = null;
    this.remotePeerId = null;
    this.lastOfferPayload = null;
    this.remoteDescSet = false;
    this.pendingIce = [];
  }
}
