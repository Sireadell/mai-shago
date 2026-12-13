// Signed receipts: every price decision and the log head can be signed with an Ed25519 key,
// so anyone can check later, with only the public key, that Mai Shago really said it.
import crypto from "node:crypto";

let priv: crypto.KeyObject;
let persistent = true;
try {
  const raw = process.env.SIGNING_KEY;
  if (raw) priv = crypto.createPrivateKey({ key: Buffer.from(raw, "base64"), format: "der", type: "pkcs8" });
  else {
    // No SIGNING_KEY: derive a stable key on the server from a secret it already holds,
    // so every server instance signs with the same key and the key never leaves the server.
    const secret = process.env.RECORD_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
    if (!secret) throw new Error("no key");
    const seed = Buffer.from(crypto.hkdfSync("sha256", secret, "mai-shago", "receipt-signing-key-v1", 32));
    priv = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
  }
} catch {
  // No key set: make a fresh one for this server run. Receipts still verify against /.well-known/signing-key.json.
  priv = crypto.generateKeyPairSync("ed25519").privateKey;
  persistent = false;
}
const pub = crypto.createPublicKey(priv);
const pubDer = pub.export({ format: "der", type: "spki" }) as Buffer;
export const KEY_ID = crypto.createHash("sha256").update(pubDer).digest("hex").slice(0, 16);

export function publicKeyInfo() {
  return {
    alg: "Ed25519",
    key_id: KEY_ID,
    public_key_pem: pub.export({ format: "pem", type: "spki" }).toString(),
    persistent,
    how_to_verify: "signature is base64 Ed25519 over the exact UTF-8 string in `signed`. Node: crypto.verify(null, Buffer.from(signed), publicKeyPem, Buffer.from(signature, 'base64'))",
  };
}

export function sign(payload: Record<string, unknown>) {
  const signed = JSON.stringify({ ...payload, signed_at: new Date().toISOString(), key_id: KEY_ID });
  return { signed, signature: crypto.sign(null, Buffer.from(signed), priv).toString("base64"), key_id: KEY_ID, alg: "Ed25519" };
}

export function verify(signed: string, signature: string) {
  return crypto.verify(null, Buffer.from(signed), pub, Buffer.from(signature, "base64"));
}
