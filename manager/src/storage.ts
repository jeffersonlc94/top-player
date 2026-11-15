import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { mkdir, readFile, writeFile, rename, readdir, stat, rm } from "node:fs/promises";
import path from "node:path";
export class PrivateStorage {
  private key!: Buffer;
  constructor(readonly directory: string) {}
  async init() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const keyPath = path.join(this.directory, "manager.key");
    try {
      this.key = await readFile(keyPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      this.key = randomBytes(32);
      await writeFile(keyPath, this.key, { flag: "wx", mode: 0o600 });
    }
    if (this.key.length !== 32) throw Error("Chave de armazenamento inválida");
  }
  seal(data: Buffer) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  }
  open(data: Buffer) {
    const cipher = createDecipheriv(
      "aes-256-gcm",
      this.key,
      data.subarray(0, 12),
    );
    cipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]);
  }
  async read(name: string) {
    try {
      return this.open(await readFile(path.join(this.directory, name)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
  }
  async write(name: string, data: Buffer) {
    if (!/^[a-z0-9.-]+$/i.test(name)) throw Error();
    const temporary = path.join(this.directory, name + ".tmp");
    try {
      await writeFile(temporary, this.seal(data), { mode: 0o600 });
      await rename(temporary, path.join(this.directory, name));
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }
  async playlistBytes() {
    let bytes = 0;
    for (const name of await readdir(this.directory)) {
      if (/^file-[a-f0-9]{64}\.enc(?:\.tmp)?$/.test(name))
        bytes += (await stat(path.join(this.directory, name))).size;
    }
    return bytes;
  }
}
export const keyHash = (key: string) =>
  createHash("sha256")
    .update(key.replace(/[\s-]/g, "").toUpperCase())
    .digest("hex");
export function validDeviceKey(header: string | undefined, hash: string) {
  if (!header?.startsWith("Bearer ") || !hash) return false;
  const actual = Buffer.from(keyHash(header.slice(7)), "hex"),
    expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
