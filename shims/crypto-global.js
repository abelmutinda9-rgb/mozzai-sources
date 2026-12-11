const c = globalThis.__mzCrypto;
export default c;
export const createHash = c.createHash, createHmac = c.createHmac, createCipheriv = c.createCipheriv,
  createDecipheriv = c.createDecipheriv, randomBytes = c.randomBytes, subtle = c.subtle,
  webcrypto = c.webcrypto, getRandomValues = c.getRandomValues, randomUUID = c.randomUUID;
