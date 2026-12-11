// Shared heavy libraries, loaded once by the app before any plugin.
import { Buffer } from "buffer";

import cryptoShim from "./crypto.js";
globalThis.Buffer = globalThis.Buffer || Buffer;

globalThis.process.env = globalThis.process.env || {};
globalThis.__mzCrypto = cryptoShim;

// buffer@6 lacks "base64url"; add it.
const B = globalThis.Buffer;
const toStd = (s) => { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return s; };
const origFrom = B.from.bind(B);
B.from = function (v, enc, len) {
  if (typeof v === "string" && enc === "base64url") return origFrom(toStd(v), "base64");
  return origFrom(v, enc, len);
};
const origIsEnc = B.isEncoding;
B.isEncoding = (e) => e === "base64url" || origIsEnc(e);
const origToString = B.prototype.toString;
B.prototype.toString = function (enc, start, end) {
  if (enc === "base64url") return origToString.call(this, "base64", start, end).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return origToString.call(this, enc, start, end);
};
