import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Passwords and the connection key are kept encrypted (AES-256-GCM) in the settings file. The key
 * that opens them is a random file beside it, in a folder the installer lets only the service and
 * administrators read (owner approved: "The key is stored encrypted on this computer").
 */

const KEY_FILE = 'secret.key';
const PREFIX = 'enc:v1:';

export class SecretBox {
  private readonly key: Buffer;

  public constructor(dataDir: string) {
    const path = join(dataDir, KEY_FILE);
    if (!existsSync(path)) {
      writeFileSync(path, randomBytes(32), { mode: 0o600 });
    }
    try {
      chmodSync(path, 0o600);
    } catch {
      // Windows keeps its own access list on the folder; chmod only matters elsewhere.
    }
    this.key = readFileSync(path);
    if (this.key.length !== 32) throw new Error(`${KEY_FILE} is damaged.`);
  }

  public seal(plain: string): string {
    if (plain === '') return '';
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return `${PREFIX}${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')}`;
  }

  /** The secret, or '' when there is none or it cannot be opened (a changed key file). */
  public open(sealed: string | undefined): string {
    if (sealed === undefined || !sealed.startsWith(PREFIX)) return '';
    try {
      const raw = Buffer.from(sealed.slice(PREFIX.length), 'base64');
      const decipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      return '';
    }
  }
}
