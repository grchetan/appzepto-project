import pino from 'pino';
import QRCode from 'qrcode';
import { logger } from '../config/logger';
import { WhatsAppAuthKey } from '../models/WhatsAppAuthKey';

export type BaileysStatus = 'disconnected' | 'connecting' | 'qr_ready' | 'connected';

export interface BaileysStateSnapshot {
  status: BaileysStatus;
  qrDataUrl: string | null;
  connectedPhone: string | null;
  lastError: string | null;
}

// Dynamic native ESM import wrapper so CommonJS TypeScript build loads ESM-only Baileys v7 cleanly
const loadESM = new Function('specifier', 'return import(specifier)') as <T>(
  specifier: string
) => Promise<T>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BaileysModule = any;

class BaileysManager {
  private sock: BaileysModule | null = null;
  private status: BaileysStatus = 'disconnected';
  private qrDataUrl: string | null = null;
  private connectedPhone: string | null = null;
  private lastError: string | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private starting = false;

  getSnapshot(): BaileysStateSnapshot {
    return {
      status: this.status,
      qrDataUrl: this.qrDataUrl,
      connectedPhone: this.connectedPhone,
      lastError: this.lastError,
    };
  }

  isConnected(): boolean {
    return this.status === 'connected' && this.sock !== null;
  }

  async hasSavedSession(): Promise<boolean> {
    const creds = await WhatsAppAuthKey.findOne({ keyId: 'creds' }).lean();
    return Boolean(creds);
  }

  async clearSession(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.sock) {
      try {
        await this.sock.logout();
      } catch {
        try {
          this.sock.end(undefined);
        } catch {
          // ignore
        }
      }
      this.sock = null;
    }
    await WhatsAppAuthKey.deleteMany({});
    this.status = 'disconnected';
    this.qrDataUrl = null;
    this.connectedPhone = null;
    this.lastError = null;
  }

  async start(reset = false): Promise<BaileysStateSnapshot> {
    if (reset) {
      await this.clearSession();
    }
    if (this.starting || this.status === 'connected') {
      return this.getSnapshot();
    }

    this.starting = true;
    this.lastError = null;
    this.status = 'connecting';

    try {
      const baileys = await loadESM<BaileysModule>('@whiskeysockets/baileys');
      const {
        default: makeWASocket,
        DisconnectReason,
        BufferJSON,
        initAuthCreds,
        fetchLatestBaileysVersion,
        proto,
      } = baileys;

      const readKey = async (keyId: string) => {
        const doc = await WhatsAppAuthKey.findOne({ keyId }).lean();
        if (!doc) return null;
        return JSON.parse(doc.data, BufferJSON.reviver);
      };

      const writeKey = async (keyId: string, value: unknown) => {
        const serialized = JSON.stringify(value, BufferJSON.replacer);
        await WhatsAppAuthKey.updateOne(
          { keyId },
          { $set: { data: serialized } },
          { upsert: true }
        );
      };

      const removeKey = async (keyId: string) => {
        await WhatsAppAuthKey.deleteOne({ keyId });
      };

      const creds = (await readKey('creds')) || initAuthCreds();
      const { version } = await fetchLatestBaileysVersion();

      const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        browser: ['Aether Atelier', 'Chrome', '1.0.0'],
        auth: {
          creds,
          keys: {
            get: async (type: string, ids: string[]) => {
              const out: Record<string, unknown> = {};
              await Promise.all(
                ids.map(async (id) => {
                  let val = await readKey(`${type}-${id}`);
                  if (type === 'app-state-sync-key' && val) {
                    val = proto.Message.AppStateSyncKeyData.fromObject(val);
                  }
                  if (val !== null && val !== undefined) {
                    out[id] = val;
                  }
                })
              );
              return out;
            },
            set: async (data: Record<string, Record<string, unknown>>) => {
              const ops: Array<Promise<unknown>> = [];
              for (const category of Object.keys(data)) {
                for (const id of Object.keys(data[category])) {
                  const val = data[category][id];
                  const keyId = `${category}-${id}`;
                  if (val) {
                    ops.push(writeKey(keyId, val));
                  } else {
                    ops.push(removeKey(keyId));
                  }
                }
              }
              await Promise.all(ops);
            },
          },
        },
      });

      this.sock = sock;

      sock.ev.on('creds.update', async () => {
        await writeKey('creds', sock.authState.creds);
      });

      sock.ev.on(
        'connection.update',
        async (update: {
          connection?: string;
          lastDisconnect?: { error?: { output?: { statusCode?: number }; message?: string } };
          qr?: string;
        }) => {
          const { connection, lastDisconnect, qr } = update;

          if (qr) {
            this.status = 'qr_ready';
            this.qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
            try {
              const ascii = await QRCode.toString(qr, { type: 'terminal', small: true });
              console.log('\n[WhatsApp QR] Scan with WhatsApp -> Linked Devices:\n' + ascii);
            } catch {
              // ignore terminal render failure
            }
          }

          if (connection === 'open') {
            this.status = 'connected';
            this.qrDataUrl = null;
            this.lastError = null;
            const rawId: string = sock.user?.id ?? '';
            this.connectedPhone = rawId ? `+${rawId.split(':')[0].split('@')[0]}` : 'Connected';
            logger.info('Baileys WhatsApp connected via QR', { phone: this.connectedPhone });
          }

          if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const loggedOut = statusCode === DisconnectReason.loggedOut;
            this.sock = null;
            this.qrDataUrl = null;

            if (loggedOut) {
              this.status = 'disconnected';
              this.connectedPhone = null;
              this.lastError = 'Logged out from WhatsApp device. Generate a new QR to reconnect.';
              await WhatsAppAuthKey.deleteMany({});
            } else {
              this.status = 'connecting';
              this.lastError =
                lastDisconnect?.error?.message ?? `Connection closed (${statusCode ?? 'unknown'})`;
              if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
              this.reconnectTimer = setTimeout(() => {
                void this.start(false);
              }, 3500);
            }
          }
        }
      );
    } catch (err) {
      this.status = 'disconnected';
      this.lastError = err instanceof Error ? err.message : String(err);
      logger.error('Failed to start Baileys WhatsApp client', { error: this.lastError });
    } finally {
      this.starting = false;
    }

    return this.getSnapshot();
  }

  async sendMessage(phone: string, text: string): Promise<{ messageId?: string; jid: string }> {
    if (!this.isConnected()) {
      throw new Error('WhatsApp QR device is not connected yet');
    }
    const digits = phone.replace(/\D/g, '');
    const normalized = digits.length === 10 ? `91${digits}` : digits;
    const jid = `${normalized}@s.whatsapp.net`;
    const sent = await this.sock.sendMessage(jid, { text });
    return { messageId: sent?.key?.id, jid };
  }
}

export const baileysManager = new BaileysManager();
