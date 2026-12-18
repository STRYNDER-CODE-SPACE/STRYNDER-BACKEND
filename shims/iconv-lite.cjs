// Minimal iconv-lite replacement for Cloudflare Workers.
// body-parser / raw-body only need to decode request bodies (almost always UTF-8).
const { StringDecoder } = require("node:string_decoder");

const ENCODINGS = {
  "utf-8": "utf8",
  utf8: "utf8",
  "utf-16le": "utf16le",
  utf16le: "utf16le",
  ucs2: "utf16le",
  "ucs-2": "utf16le",
  ascii: "ascii",
  "us-ascii": "ascii",
  latin1: "latin1",
  "iso-8859-1": "latin1",
  binary: "latin1",
};

const resolve = (encoding) => ENCODINGS[String(encoding).toLowerCase()];

module.exports = {
  encodingExists(encoding) {
    return resolve(encoding) !== undefined;
  },
  getDecoder(encoding) {
    const name = resolve(encoding);
    if (!name) throw new Error("Encoding not recognized: '" + encoding + "'");
    return new StringDecoder(name);
  },
  decode(buffer, encoding) {
    return Buffer.from(buffer).toString(resolve(encoding) || "utf8");
  },
  encode(string, encoding) {
    return Buffer.from(string, resolve(encoding) || "utf8");
  },
};