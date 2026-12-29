/**
 * Minimal, zero-dependency MQTT 3.1.1 client over native browser WebSocket (WSS).
 * Supports CONNECT, CONNACK, SUBSCRIBE, SUBACK, PUBLISH (QoS 0), PINGREQ/PINGRESP, DISCONNECT.
 * Used purely as a lightweight, end-to-end-encrypted signaling & NAT-fallback transport.
 */

export interface MqttIncomingMessage {
  topic: string;
  payload: Uint8Array;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function encodeRemainingLength(length: number): Uint8Array {
  const bytes: number[] = [];
  let x = length;
  do {
    let encoded = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encoded |= 0x80;
    bytes.push(encoded);
  } while (x > 0);
  return new Uint8Array(bytes);
}

export function decodeRemainingLength(
  buf: Uint8Array,
  offset: number
): { value: number; bytesRead: number } | null {
  let multiplier = 1;
  let value = 0;
  let bytesRead = 0;
  while (true) {
    if (offset + bytesRead >= buf.length) return null;
    const encodedByte = buf[offset + bytesRead];
    bytesRead += 1;
    value += (encodedByte & 0x7f) * multiplier;
    if ((encodedByte & 0x80) === 0) {
      return { value, bytesRead };
    }
    multiplier *= 128;
    if (bytesRead >= 4) {
      throw new Error('Malformed MQTT remaining length');
    }
  }
}

function encodeUtf8String(str: string): Uint8Array {
  const utf8 = textEncoder.encode(str);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function encodeConnectPacket(
  clientId: string,
  keepAliveSec = 30,
  username?: string,
  password?: string
): Uint8Array {
  const protocolName = encodeUtf8String('MQTT');
  const protocolLevel = new Uint8Array([0x04]); // MQTT 3.1.1
  let connectFlagsVal = 0x02; // Clean Session = 1
  const payloadParts: Uint8Array[] = [encodeUtf8String(clientId)];
  if (username !== undefined) {
    connectFlagsVal |= 0x80;
    payloadParts.push(encodeUtf8String(username));
  }
  if (password !== undefined) {
    connectFlagsVal |= 0x40;
    payloadParts.push(encodeUtf8String(password));
  }
  const connectFlags = new Uint8Array([connectFlagsVal]);
  const keepAlive = new Uint8Array([(keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]);

  const body = concatBytes([protocolName, protocolLevel, connectFlags, keepAlive, ...payloadParts]);
  const remLen = encodeRemainingLength(body.length);
  return concatBytes([new Uint8Array([0x10]), remLen, body]);
}

export function encodeSubscribePacket(packetId: number, topic: string): Uint8Array {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeUtf8String(topic);
  const qos = new Uint8Array([0x00]); // QoS 0
  const body = concatBytes([idBytes, topicBytes, qos]);
  const remLen = encodeRemainingLength(body.length);
  return concatBytes([new Uint8Array([0x82]), remLen, body]);
}

export function encodePublishPacket(topic: string, payload: Uint8Array | string): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = typeof payload === 'string' ? textEncoder.encode(payload) : payload;
  const body = concatBytes([topicBytes, payloadBytes]);
  const remLen = encodeRemainingLength(body.length);
  return concatBytes([new Uint8Array([0x30]), remLen, body]);
}

export function encodePingReqPacket(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

export function encodeDisconnectPacket(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export type DecodedMqttPacket =
  | { type: 'connack'; returnCode: number }
  | { type: 'suback'; packetId: number; returnCode: number }
  | { type: 'publish'; topic: string; payload: Uint8Array }
  | { type: 'pingresp' }
  | { type: 'other'; packetType: number };

/**
 * Decodes as many complete MQTT packets as possible from `buffer`,
 * returning both the decoded packets and any trailing incomplete bytes.
 */
export function decodeMqttPackets(buffer: Uint8Array): {
  packets: DecodedMqttPacket[];
  remaining: Uint8Array;
} {
  const packets: DecodedMqttPacket[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    const headerByte = buffer[offset];
    const packetType = (headerByte >> 4) & 0x0f;
    const rem = decodeRemainingLength(buffer, offset + 1);
    if (!rem) break;

    const frameStart = offset + 1 + rem.bytesRead;
    const frameEnd = frameStart + rem.value;
    if (frameEnd > buffer.length) break;

    const body = buffer.subarray(frameStart, frameEnd);

    if (packetType === 2 && body.length >= 2) {
      packets.push({ type: 'connack', returnCode: body[1] });
    } else if (packetType === 9 && body.length >= 3) {
      const packetId = (body[0] << 8) | body[1];
      packets.push({ type: 'suback', packetId, returnCode: body[2] });
    } else if (packetType === 3 && body.length >= 2) {
      const qos = (headerByte >> 1) & 0x03;
      const topicLen = (body[0] << 8) | body[1];
      const topicEnd = 2 + topicLen;
      if (topicEnd <= body.length) {
        const topic = textDecoder.decode(body.subarray(2, topicEnd));
        const payloadStart = qos > 0 ? topicEnd + 2 : topicEnd;
        const payload = body.slice(Math.min(payloadStart, body.length));
        packets.push({ type: 'publish', topic, payload });
      }
    } else if (packetType === 13) {
      packets.push({ type: 'pingresp' });
    } else {
      packets.push({ type: 'other', packetType });
    }

    offset = frameEnd;
  }

  return {
    packets,
    remaining: offset < buffer.length ? buffer.slice(offset) : new Uint8Array(0),
  };
}

export interface MqttWsOptions {
  url: string;
  username?: string;
  password?: string;
  clientId?: string;
  connectTimeoutMs?: number;
  keepAliveSec?: number;
  WebSocketImpl?: typeof WebSocket;
}

export class MqttWsClient {
  private ws: WebSocket | null = null;
  private rxBuf: Uint8Array = new Uint8Array(0);
  private nextPacketId = 1;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private subResolvers = new Map<number, { resolve: () => void; reject: (err: Error) => void }>();
  private messageListeners = new Set<(msg: MqttIncomingMessage) => void>();
  private closeListeners = new Set<() => void>();
  private closed = false;

  readonly url: string;
  readonly username?: string;
  readonly password?: string;
  private readonly clientId: string;
  private readonly connectTimeoutMs: number;
  private readonly keepAliveSec: number;
  private readonly WebSocketCtor: typeof WebSocket;

  constructor(options: MqttWsOptions) {
    let cleanedUrl = options.url;
    let parsedUser = options.username;
    let parsedPass = options.password;
    try {
      const u = new URL(options.url);
      if (u.username || u.password) {
        if (parsedUser === undefined && u.username) {
          parsedUser = decodeURIComponent(u.username);
        }
        if (parsedPass === undefined && u.password) {
          parsedPass = decodeURIComponent(u.password);
        }
        u.username = '';
        u.password = '';
        cleanedUrl = u.toString();
      }
    } catch {
      // keep raw URL if not parseable
    }

    this.url = cleanedUrl;
    this.username = parsedUser;
    this.password = parsedPass;
    this.clientId =
      options.clientId ??
      `gf_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    this.connectTimeoutMs = options.connectTimeoutMs ?? 5500;
    this.keepAliveSec = options.keepAliveSec ?? 30;
    this.WebSocketCtor = options.WebSocketImpl ?? WebSocket;
  }

  get isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === this.WebSocketCtor.OPEN && !this.closed;
  }

  onMessage(cb: (msg: MqttIncomingMessage) => void): () => void {
    this.messageListeners.add(cb);
    return () => this.messageListeners.delete(cb);
  }

  onClose(cb: () => void): () => void {
    this.closeListeners.add(cb);
    return () => this.closeListeners.delete(cb);
  }

  connect(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (this.closed) {
        reject(new Error('MQTT client already closed'));
        return;
      }

      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          this.close();
          reject(err);
        } else {
          resolve();
        }
      };

      const timer = setTimeout(() => {
        finish(new Error(`MQTT connect timeout (${this.url})`));
      }, this.connectTimeoutMs);

      let ws: WebSocket;
      try {
        ws = new this.WebSocketCtor(this.url, 'mqtt');
        ws.binaryType = 'arraybuffer';
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      this.ws = ws;

      ws.onopen = () => {
        try {
          ws.send(encodeConnectPacket(this.clientId, this.keepAliveSec, this.username, this.password));
        } catch (err) {
          finish(err instanceof Error ? err : new Error(String(err)));
        }
      };

      ws.onerror = () => {
        finish(new Error(`MQTT WebSocket error (${this.url})`));
      };

      ws.onclose = () => {
        this.stopPing();
        if (!settled) {
          finish(new Error(`MQTT closed before CONNACK (${this.url})`));
        }
        for (const pending of this.subResolvers.values()) {
          pending.reject(new Error('MQTT closed while subscribing'));
        }
        this.subResolvers.clear();
        if (!this.closed) {
          this.closed = true;
          for (const cb of this.closeListeners) cb();
        }
      };

      ws.onmessage = (event) => {
        const chunk =
          event.data instanceof ArrayBuffer
            ? new Uint8Array(event.data)
            : event.data instanceof Uint8Array
              ? event.data
              : typeof event.data === 'string'
                ? textEncoder.encode(event.data)
                : null;
        if (!chunk) return;

        const merged = this.rxBuf.length > 0 ? concatBytes([this.rxBuf, chunk]) : chunk;
        let decoded: ReturnType<typeof decodeMqttPackets>;
        try {
          decoded = decodeMqttPackets(merged);
        } catch (err) {
          finish(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        this.rxBuf = decoded.remaining;

        for (const pkt of decoded.packets) {
          if (pkt.type === 'connack') {
            if (pkt.returnCode === 0) {
              this.startPing();
              finish();
            } else {
              finish(new Error(`MQTT CONNACK refused (${pkt.returnCode})`));
            }
          } else if (pkt.type === 'suback') {
            const waiter = this.subResolvers.get(pkt.packetId);
            if (waiter) {
              this.subResolvers.delete(pkt.packetId);
              if (pkt.returnCode === 0x80) {
                waiter.reject(new Error('MQTT subscription rejected'));
              } else {
                waiter.resolve();
              }
            }
          } else if (pkt.type === 'publish') {
            for (const cb of this.messageListeners) {
              cb({ topic: pkt.topic, payload: pkt.payload });
            }
          }
        }
      };
    });
  }

  subscribe(topic: string, timeoutMs = 4000): Promise<void> {
    if (!this.isOpen || !this.ws) {
      return Promise.reject(new Error('MQTT socket not connected'));
    }
    const packetId = this.nextPacketId;
    this.nextPacketId = (this.nextPacketId % 65534) + 1;

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.subResolvers.delete(packetId);
        reject(new Error('MQTT SUBACK timeout'));
      }, timeoutMs);

      this.subResolvers.set(packetId, {
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      try {
        this.ws!.send(encodeSubscribePacket(packetId, topic));
      } catch (err) {
        clearTimeout(timer);
        this.subResolvers.delete(packetId);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  publish(topic: string, payload: string | Uint8Array): void {
    if (!this.isOpen || !this.ws) {
      throw new Error('MQTT socket not connected');
    }
    this.ws.send(encodePublishPacket(topic, payload));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        if (ws.readyState === this.WebSocketCtor.OPEN) {
          ws.send(encodeDisconnectPacket());
        }
      } catch {
        // ignore close send failure
      }
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    for (const cb of this.closeListeners) cb();
  }

  private startPing(): void {
    this.stopPing();
    const intervalMs = Math.max(10_000, Math.floor((this.keepAliveSec * 1000) * 0.65));
    this.pingTimer = setInterval(() => {
      if (this.isOpen && this.ws) {
        try {
          this.ws.send(encodePingReqPacket());
        } catch {
          // ignore
        }
      }
    }, intervalMs);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
