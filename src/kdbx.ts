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
