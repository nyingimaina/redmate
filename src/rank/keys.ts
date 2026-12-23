// A player is a key pair made on their device. ECDSA P-256, which every WebView we support has.
const enc = new TextEncoder()
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' } as const
const signing = { name: 'ECDSA', hash: 'SHA-256' } as const

export const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export interface Player {
  /** The public key, which is the player's identity. */
  id: string
  sign(statement: unknown[]): Promise<string>
}

/** The private half cannot be read back out, even by this app. */
export async function newKeys(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(algorithm, false, ['sign', 'verify'])
}

export async function player(keys: CryptoKeyPair): Promise<Player> {
  const id = b64(await crypto.subtle.exportKey('raw', keys.publicKey))
  return { id, sign: async (s) => b64(await crypto.subtle.sign(signing, keys.privateKey, enc.encode(JSON.stringify(s)))) }
}

export const digest = async (statement: unknown[]) => b64(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(statement))))

export async function signedBy(id: string, statement: unknown[], signature: string) {
  try {
    const key = await crypto.subtle.importKey('raw', bytes(id), algorithm, false, ['verify'])
    return await crypto.subtle.verify(signing, key, bytes(signature), enc.encode(JSON.stringify(statement)))
  } catch { return false }
}
