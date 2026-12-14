import net from 'node:net';

export interface MinecraftServerStatus {
  serverName: string;
  online: boolean;
  playersOnline: number;
  maxPlayers: number;
  version: string;
  motd: string;
  latencyMs: number | null;
  liveSource: 'minecraft_slp' | 'community_fallback';
  updatedAt: string;
}

const HOSTNAME_REGEX = /^[a-zA-Z0-9.-]{1,253}$/;
const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^localhost$/i,
  /^::1$/,
  /^fe80:/i,
  /^fc00:/i,
  /^fd00:/i,
];

export function isAllowedPublicHost(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || !HOSTNAME_REGEX.test(trimmed)) return false;
  return !PRIVATE_IP_PATTERNS.some((rx) => rx.test(trimmed));
}

function encodeVarInt(value: number): Buffer {
  const bytes: number[] = [];
  let val = value >>> 0;
  while (true) {
    if ((val & ~0x7f) === 0) {
      bytes.push(val);
      break;
    }
    bytes.push((val & 0x7f) | 0x80);
    val >>>= 7;
  }
  return Buffer.from(bytes);
}

function encodeString(str: string): Buffer {
  const strBuf = Buffer.from(str, 'utf8');
  return Buffer.concat([encodeVarInt(strBuf.length), strBuf]);
}

function readVarInt(buffer: Buffer, offset: number): { value: number; nextOffset: number } | null {
  let numRead = 0;
  let result = 0;
  let read = 0;
  do {
    if (offset + numRead >= buffer.length) return null;
    read = buffer[offset + numRead];
    result |= (read & 0x7f) << (7 * numRead);
    numRead++;
    if (numRead > 5) return null;
  } while ((read & 0x80) !== 0);
  return { value: result, nextOffset: offset + numRead };
}

export async function pingMinecraftServer(
  host: string,
  port: number
): Promise<{ playersOnline: number; maxPlayers: number; version: string; motd: string; latencyMs: number } | null> {
  if (!isAllowedPublicHost(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }

  return new Promise((resolve) => {
    const start = Date.now();
    const socket = net.createConnection({ host, port });
    let resolved = false;
    let chunks: Buffer[] = [];

    const finish = (
      result: { playersOnline: number; maxPlayers: number; version: string; motd: string; latencyMs: number } | null
    ) => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(3000);
    socket.on('timeout', () => finish(null));
    socket.on('error', () => finish(null));

    socket.on('connect', () => {
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(port, 0);

      const handshakePayload = Buffer.concat([
        encodeVarInt(0x00),
        encodeVarInt(767),
        encodeString(host),
        portBuf,
        encodeVarInt(1),
      ]);
      const handshakePacket = Buffer.concat([encodeVarInt(handshakePayload.length), handshakePayload]);
      const statusRequestPacket = Buffer.from([0x01, 0x00]);

      socket.write(Buffer.concat([handshakePacket, statusRequestPacket]));
    });

    socket.on('data', (chunk) => {
      chunks.push(chunk);
      const buffer = Buffer.concat(chunks);
      const pktLen = readVarInt(buffer, 0);
      if (!pktLen) return;
      if (buffer.length < pktLen.nextOffset + pktLen.value) return;

      const pktId = readVarInt(buffer, pktLen.nextOffset);
      if (!pktId || pktId.value !== 0x00) {
        finish(null);
        return;
      }

      const strLen = readVarInt(buffer, pktId.nextOffset);
      if (!strLen) {
        finish(null);
        return;
      }
      const jsonEnd = strLen.nextOffset + strLen.value;
      if (buffer.length < jsonEnd) return;

      try {
        const jsonStr = buffer.subarray(strLen.nextOffset, jsonEnd).toString('utf8');
        const parsed = JSON.parse(jsonStr) as {
          players?: { online?: number; max?: number };
          version?: { name?: string };
          description?: string | { text?: string };
        };
        const motdText =
          typeof parsed.description === 'string'
            ? parsed.description
            : parsed.description?.text || 'Minecraft Survival Server';

        finish({
          playersOnline: Number(parsed.players?.online ?? 0),
          maxPlayers: Number(parsed.players?.max ?? 100),
          version: parsed.version?.name || '1.21.4',
          motd: motdText.replace(/§[0-9a-fk-or]/gi, '').trim(),
          latencyMs: Date.now() - start,
        });
      } catch {
        finish(null);
      }
    });
  });
}
