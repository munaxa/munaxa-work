import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/** The settings page's password, kept as a scrypt hash. At least ten characters (design). */

export const MIN_PASSWORD = 10;
const OPTIONS: ScryptOptions = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, 32, OPTIONS, (error, key) => {
      if (error === null) resolve(key);
      else reject(error);
    });
  });

export const hashPassword = async (password: string): Promise<string> => {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString('base64')}:${(await derive(password, salt)).toString('base64')}`;
};

export const verifyPassword = async (
  password: string,
  stored: string | undefined,
): Promise<boolean> => {
  const parts = stored?.split(':');
  if (parts?.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2] ?? '', 'base64');
  const actual = await derive(password, Buffer.from(parts[1] ?? '', 'base64'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};
