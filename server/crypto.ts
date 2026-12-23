import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 12;

let cachedKey: Buffer | null = null;
let cachedKeyPath: string | null = null;

export function getDataDir(): string {
  const custom = process.env.MANY_MUSE_DATA_DIR;
  const dir = custom ? path.resolve(custom) : path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getKeyFilePath(): string {
  return path.join(getDataDir(), '.master.key');
}

export function getMasterKey(): Buffer {
  const keyPath = getKeyFilePath();
  if (cachedKey && cachedKeyPath === keyPath) {
    return cachedKey;
  }

  if (process.env.MANY_MUSE_MASTER_KEY) {
    cachedKey = crypto.scryptSync(process.env.MANY_MUSE_MASTER_KEY, 'many-muse-salt-v1', KEY_LENGTH);
    cachedKeyPath = keyPath;
    return cachedKey;
  }

  if (fs.existsSync(keyPath)) {
    const hex = fs.readFileSync(keyPath, 'utf8').trim();
    if (hex.length === KEY_LENGTH * 2) {
      cachedKey = Buffer.from(hex, 'hex');
      cachedKeyPath = keyPath;
      return cachedKey;
    }
  }

  const fresh = crypto.randomBytes(KEY_LENGTH);
  fs.writeFileSync(keyPath, fresh.toString('hex'), { mode: 0o600 });
  cachedKey = fresh;
  cachedKeyPath = keyPath;
  return fresh;
}

export function encryptSecret(plaintext: string, keyOverride?: Buffer): string {
  if (!plaintext) return '';
  const key = keyOverride ?? getMasterKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string, keyOverride?: Buffer): string {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Định dạng dữ liệu mã hóa AES-256-GCM không hợp lệ');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = keyOverride ?? getMasterKey();
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskSecret(value: string): string {
  if (!value) return 'Chưa thiết lập';
  const clean = value.trim();
  if (clean.length <= 10) return '••••••••••';
  return `${clean.slice(0, 6)}••••••••${clean.slice(-4)}`;
}

export function getMasterKeyFingerprint(): string {
  const key = getMasterKey();
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  return `SHA256:${hash.slice(0, 12).toUpperCase()}`;
}

export function rotateMasterKeyOnDisk(): { oldKey: Buffer; newKey: Buffer; fingerprint: string } {
  const oldKey = Buffer.from(getMasterKey());
  const newKey = crypto.randomBytes(KEY_LENGTH);
  const keyPath = getKeyFilePath();
  fs.writeFileSync(keyPath, newKey.toString('hex'), { mode: 0o600 });
  cachedKey = newKey;
  cachedKeyPath = keyPath;
  return {
    oldKey,
    newKey,
    fingerprint: getMasterKeyFingerprint(),
  };
}
