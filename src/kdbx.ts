// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * VAULT-001: vaults of passwords in the KDBX 4 format — the open format of
 * the password managers of every system — read and written on the device:
 * the key derived by Argon2 (WebAssembly bundled with the application),
 * entries and groups as plain values to show and change.
 */
import * as kdbxModule from 'kdbxweb';
import { argon2d, argon2id } from 'hash-wasm';

type Kdbxweb = typeof kdbxModule;
const kdbxweb = ((kdbxModule as unknown as { default?: Kdbxweb }).default ?? kdbxModule) as Kdbxweb;
export type Kdbx = kdbxModule.Kdbx;

let argonSet = false;
function setup(): void {
  if (argonSet) return;
  argonSet = true;
  kdbxweb.CryptoEngine.setArgon2Impl(async (password, salt, memory, iterations, length, parallelism, type) => {
    const fn = type === 2 ? argon2id : argon2d;
    const out = await fn({ password: new Uint8Array(password), salt: new Uint8Array(salt), memorySize: memory, iterations, hashLength: length, parallelism, outputType: 'binary' });
    return out.slice().buffer;
  });
}

const credentials = async (password: string, keyFile?: Uint8Array): Promise<kdbxModule.Credentials> => {
  const c = new kdbxweb.Credentials(kdbxweb.ProtectedValue.fromString(password), keyFile ? (keyFile.slice().buffer as ArrayBuffer) : null);
  await c.ready;
  return c;
};

export class WrongKeyError extends Error {
  constructor() {
    super('The master password (or the key file) does not open this vault.');
    this.name = 'WrongKeyError';
  }
}

export async function openVault(bytes: Uint8Array, password: string, keyFile?: Uint8Array): Promise<Kdbx> {
  setup();
  try {
    return await kdbxweb.Kdbx.load(bytes.slice().buffer as ArrayBuffer, await credentials(password, keyFile));
  } catch (err) {
    if ((err as { code?: string }).code === kdbxweb.Consts.ErrorCodes.InvalidKey) throw new WrongKeyError();
    throw err;
  }
}

/** A new vault, its key derived by Argon2id (64 MiB, 3 passes, as recommended for such files). */
export async function newVault(name: string, password: string): Promise<Kdbx> {
  setup();
  const db = kdbxweb.Kdbx.create(await credentials(password), name);
  db.setKdf(kdbxweb.Consts.KdfId.Argon2id);
  const params = db.header.kdfParameters!;
  params.set('M', kdbxweb.VarDictionary.ValueType.UInt64, kdbxweb.Int64.from(64 * 1024 * 1024));
  params.set('I', kdbxweb.VarDictionary.ValueType.UInt64, kdbxweb.Int64.from(3));
  params.set('P', kdbxweb.VarDictionary.ValueType.UInt32, 2);
  return db;
}

export async function saveVault(db: Kdbx): Promise<Uint8Array> {
  setup();
  return new Uint8Array(await db.save());
}

/** Inspect the public KDBX header before invoking its key derivation or decompressor. */
export function hasPortableHeader(bytes: Uint8Array): boolean {
  try {
    const header = kdbxweb.KdbxHeader.read(new kdbxweb.BinaryStream(bytes.slice().buffer as ArrayBuffer),
      new kdbxweb.KdbxContext({kdbx:new kdbxweb.Kdbx()}));
    const kdf = header.kdfParameters;
    const id = kdf?.get('$UUID');
    return header.versionMajor === 4 && header.versionMinor === 0 && header.compression === 0 &&
      header.dataCipherUuid?.id === kdbxweb.Consts.CipherId.Aes &&
      id instanceof ArrayBuffer && new kdbxweb.KdbxUuid(id).id === kdbxweb.Consts.KdfId.Argon2id &&
      Number(kdf?.get('M')) === 64 * 1024 * 1024 && Number(kdf?.get('I')) === 3 &&
      Number(kdf?.get('P')) === 2 && Number(kdf?.get('V')) === 19;
  } catch { return false; }
}

/** Preserve Markdown whitespace through KDBX's XML serialisation. */
export function protectedText(value: string): kdbxModule.ProtectedValue {
  return kdbxweb.ProtectedValue.fromString(value);
}

/** Prepare a new web vault's root ID before the browser sees its sign-up form. */
export function setNewRootId(db: Kdbx, uuid: string): void {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(uuid)) throw new Error('Invalid vault UUID');
  const bytes = Uint8Array.from(uuid.replaceAll('-', '').match(/../g)!, pair => parseInt(pair, 16));
  const root = new kdbxweb.KdbxUuid(bytes.buffer);
  db.getDefaultGroup().uuid = root;
  db.meta.lastSelectedGroup = root;
  db.meta.lastTopVisibleGroup = root;
}

export function rootId(db: Kdbx): string {
  const hex = Array.from(new Uint8Array(db.getDefaultGroup().uuid.bytes), b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
