import * as CFB from 'cfb';
import {
  configure as configureZip,
  ZipReader,
  Uint8ArrayReader,
  Uint8ArrayWriter
} from '@zip.js/zip.js';

configureZip({ useWebWorkers: false });

/**
 * 순수 브라우저(WebCrypto) + Node 호환 MS-OFFCRYPTO Agile Encryption (v4.4) 복호화기
 * - 뱅크샐러드 [데이터 내보내기 -> 파일로 받기]에서 설정한 비밀번호가 걸린 .xlsx 원본 파일을
 *   별도 서버나 엑셀 프로그램 없이 브라우저/모바일에서 즉시 복호화합니다.
 */

function getSubtle() {
  if (globalThis.crypto?.subtle) return globalThis.crypto.subtle;
  throw new Error('이 브라우저는 WebCrypto 암호화 API를 지원하지 않습니다.');
}

function base64ToBytes(b64) {
  const clean = b64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

function concatBytes(...arrays) {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const res = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    res.set(a, offset);
    offset += a.length;
  }
  return res;
}

function uint32LE(num) {
  const b = new Uint8Array(4);
  b[0] = num & 0xff;
  b[1] = (num >>> 8) & 0xff;
  b[2] = (num >>> 16) & 0xff;
  b[3] = (num >>> 24) & 0xff;
  return b;
}

function utf16LE(str) {
  const out = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i * 2] = code & 0xff;
    out[i * 2 + 1] = (code >>> 8) & 0xff;
  }
  return out;
}

function fitLength(bytes, len, padByte = 0x36) {
  if (bytes.length === len) return bytes;
  if (bytes.length > len) return bytes.slice(0, len);
  const out = new Uint8Array(len);
  out.fill(padByte);
  out.set(bytes, 0);
  return out;
}

// 고속 순수 JS SHA-512 (100,000 spinCount를 비동기 오버헤드 없이 ~30ms 내 처리)
const SHA512_K = [
  0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
  0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
  0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
  0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
  0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
  0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
  0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
  0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
  0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
  0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
  0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
  0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
  0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
  0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
  0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
  0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
  0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
  0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
  0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
  0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n
];

const MASK64 = 0xffffffffffffffffn;
function rotr64(x, n) {
  return ((x >> n) | (x << (64n - n))) & MASK64;
}

function sha512Sync(msg) {
  let h0 = 0x6a09e667f3bcc908n;
  let h1 = 0xbb67ae8584caa73bn;
  let h2 = 0x3c6ef372fe94f82bn;
  let h3 = 0xa54ff53a5f1d36f1n;
  let h4 = 0x510e527fade682d1n;
  let h5 = 0x9b05688c2b3e6c1fn;
  let h6 = 0x1f83d9abfb41bd6bn;
  let h7 = 0x5be0cd19137e2179n;

  const bitLen = BigInt(msg.length) * 8n;
  const padLen = (112 - ((msg.length + 1) % 128) + 128) % 128;
  const totalLen = msg.length + 1 + padLen + 16;
  const buf = new Uint8Array(totalLen);
  buf.set(msg, 0);
  buf[msg.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setBigUint64(totalLen - 8, bitLen, false);

  const W = new BigUint64Array(80);
  for (let off = 0; off < totalLen; off += 128) {
    for (let i = 0; i < 16; i++) {
      W[i] = dv.getBigUint64(off + i * 8, false);
    }
    for (let i = 16; i < 80; i++) {
      const s0 = rotr64(W[i - 15], 1n) ^ rotr64(W[i - 15], 8n) ^ (W[i - 15] >> 7n);
      const s1 = rotr64(W[i - 2], 19n) ^ rotr64(W[i - 2], 61n) ^ (W[i - 2] >> 6n);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) & MASK64;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 80; i++) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA512_K[i] + W[i]) & MASK64;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) & MASK64;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) & MASK64;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) & MASK64;
    }

    h0 = (h0 + a) & MASK64;
    h1 = (h1 + b) & MASK64;
    h2 = (h2 + c) & MASK64;
    h3 = (h3 + d) & MASK64;
    h4 = (h4 + e) & MASK64;
    h5 = (h5 + f) & MASK64;
    h6 = (h6 + g) & MASK64;
    h7 = (h7 + h) & MASK64;
  }

  const out = new Uint8Array(64);
  const outDv = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((hv, idx) => {
    outDv.setBigUint64(idx * 8, hv, false);
  });
  return out;
}

async function hashBytes(algo, data) {
  const norm = (algo || 'SHA512').toUpperCase().replace('-', '');
  if (norm === 'SHA512') {
    return sha512Sync(data);
  }
  const webAlgo = norm === 'SHA256' ? 'SHA-256' : norm === 'SHA384' ? 'SHA-384' : 'SHA-1';
  const digest = await getSubtle().digest(webAlgo, data);
  return new Uint8Array(digest);
}

/**
 * WebCrypto AES-CBC(PKCS7 패딩 강제)를 이용해 MS-OFFCRYPTO 무패딩(No-Padding) AES-CBC 복호화 수행
 */
async function aesCbcDecryptNoPad(rawKeyBytes, ivBytes, ciphertext) {
  if (ciphertext.length === 0) return new Uint8Array(0);
  const subtle = getSubtle();
  const key = await subtle.importKey(
    'raw',
    rawKeyBytes,
    { name: 'AES-CBC' },
    false,
    ['encrypt', 'decrypt']
  );

  const lastCipherBlock = ciphertext.subarray(ciphertext.length - 16);
  const padPlain = new Uint8Array(16).fill(16);
  const encPad = new Uint8Array(
    await subtle.encrypt({ name: 'AES-CBC', iv: lastCipherBlock }, key, padPlain)
  );
  const synthesizedPadBlock = encPad.subarray(0, 16);
  const combined = concatBytes(ciphertext, synthesizedPadBlock);

  const decrypted = await subtle.decrypt({ name: 'AES-CBC', iv: ivBytes }, key, combined);
  return new Uint8Array(decrypted);
}

function parseXmlTagAttrs(xmlStr, tagName) {
  const regex = new RegExp(`<[^>]*${tagName}\\b([^>]*)>`, 'i');
  const m = xmlStr.match(regex);
  if (!m) return null;
  const attrs = {};
  const attrRegex = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let am;
  while ((am = attrRegex.exec(m[1])) !== null) {
    attrs[am[1]] = am[2];
  }
  return attrs;
}

export function isOleEncryptedBuffer(uint8) {
  return (
    uint8.length >= 8 &&
    uint8[0] === 0xd0 &&
    uint8[1] === 0xcf &&
    uint8[2] === 0x11 &&
    uint8[3] === 0xe0 &&
    uint8[4] === 0xa1 &&
    uint8[5] === 0xb1 &&
    uint8[6] === 0x1a &&
    uint8[7] === 0xe1
  );
}

/**
 * 암호가 걸린 .xlsx 또는 .zip 버퍼를 복호화하여 순수 .xlsx Uint8Array로 반환
 */
export async function ensureDecryptedXlsxBytes(inputBytes, password = '') {
  const uint8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);

  // 1. ZIP 시그니처(PK\x03\x04): 일반 .xlsx 이거나 .xlsx를 담은 일반/암호화 .zip 압축파일
  if (uint8[0] === 0x50 && uint8[1] === 0x4b) {
    const reader = new ZipReader(new Uint8ArrayReader(uint8));
    try {
      const entries = await reader.getEntries();
      if (entries.some((e) => e.filename === 'xl/workbook.xml')) {
        return uint8; // 이미 암호 없는 정상 .xlsx
      }

      const xlsxEntry = entries.find(
        (e) =>
          !e.directory &&
          (e.filename.toLowerCase().endsWith('.xlsx') || e.filename.toLowerCase().endsWith('.xls'))
      );

      if (!xlsxEntry) {
        return uint8;
      }

      if (xlsxEntry.encrypted && !password) {
        const err = new Error(
          '비밀번호가 설정된 압축(.zip) 파일입니다. 뱅크샐러드 내보내기 고정 암호를 입력해 주세요.'
        );
        err.code = 'PASSWORD_REQUIRED';
        throw err;
      }

      try {
        const inner = await xlsxEntry.getData(
          new Uint8ArrayWriter(),
          xlsxEntry.encrypted ? { password } : undefined
        );
        return await ensureDecryptedXlsxBytes(inner, password);
      } catch (zipErr) {
        const msg = String(zipErr?.message || zipErr || '');
        if (/password|signature|encrypted/i.test(msg)) {
          const err = new Error(
            '압축(.zip) 파일 비밀번호가 일치하지 않습니다. 뱅크샐러드 내보내기 시 설정한 비밀번호를 확인해 주세요.'
          );
          err.code = 'WRONG_PASSWORD';
          throw err;
        }
        throw zipErr;
      }
    } finally {
      await reader.close();
    }
  }

  // 2. OLE Compound File Binary (암호화된 .xlsx)
  if (!isOleEncryptedBuffer(uint8)) {
    throw new Error('지원하지 않는 파일 형식입니다. 뱅크샐러드 엑셀(.xlsx) 파일을 선택해 주세요.');
  }

  const cfb = CFB.read(uint8, { type: 'array' });
  const encInfoEntry = CFB.find(cfb, 'EncryptionInfo');
  const encPkgEntry = CFB.find(cfb, 'EncryptedPackage');

  if (!encInfoEntry || !encPkgEntry) {
    // 암호화가 아닌 구형 .xls 파일일 가능성
    return uint8;
  }

  if (!password) {
    const err = new Error('비밀번호가 설정된 엑셀 파일입니다. 뱅크샐러드 내보내기 비밀번호를 입력해 주세요.');
    err.code = 'PASSWORD_REQUIRED';
    throw err;
  }

  const infoBytes =
    encInfoEntry.content instanceof Uint8Array
      ? encInfoEntry.content
      : new Uint8Array(encInfoEntry.content);
  const pkgBytes =
    encPkgEntry.content instanceof Uint8Array
      ? encPkgEntry.content
      : new Uint8Array(encPkgEntry.content);

  const vMajor = infoBytes[0] | (infoBytes[1] << 8);
  const vMinor = infoBytes[2] | (infoBytes[3] << 8);

  if (vMajor !== 4 || vMinor !== 4) {
    throw new Error(`지원하지 않는 오피스 암호화 버전(v${vMajor}.${vMinor})입니다.`);
  }

  const xmlStr = new TextDecoder('utf-8').decode(infoBytes.subarray(8));
  const keyData = parseXmlTagAttrs(xmlStr, 'keyData');
  const encKey = parseXmlTagAttrs(xmlStr, 'encryptedKey');

  if (!keyData || !encKey) {
    throw new Error('엑셀 암호화 메타데이터(EncryptionInfo)를 읽을 수 없습니다.');
  }

  const spinCount = Number(encKey.spinCount || 100000);
  const keySalt = base64ToBytes(encKey.saltValue);
  const keyHashAlgo = encKey.hashAlgorithm || 'SHA512';
  const keyBits = Number(encKey.keyBits || 256);
  const keyByteLen = keyBits / 8;
  const hashSize = Number(encKey.hashSize || 64);

  // 비밀번호 키 파생: H_0 = Hash(salt + UTF16LE(password)), spinCount 반복
  const pwBytes = utf16LE(password);
  let h = await hashBytes(keyHashAlgo, concatBytes(keySalt, pwBytes));

  if ((keyHashAlgo || '').toUpperCase().replace('-', '') === 'SHA512') {
    const iterBuf = new Uint8Array(4 + 64);
    for (let i = 0; i < spinCount; i++) {
      iterBuf[0] = i & 0xff;
      iterBuf[1] = (i >>> 8) & 0xff;
      iterBuf[2] = (i >>> 16) & 0xff;
      iterBuf[3] = (i >>> 24) & 0xff;
      iterBuf.set(h, 4);
      h = sha512Sync(iterBuf);
    }
  } else {
    for (let i = 0; i < spinCount; i++) {
      h = await hashBytes(keyHashAlgo, concatBytes(uint32LE(i), h));
    }
  }

  const BLOCK_VERIFIER_INPUT = new Uint8Array([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]);
  const BLOCK_VERIFIER_VALUE = new Uint8Array([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]);
  const BLOCK_KEY_VALUE = new Uint8Array([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]);

  const kVerifierInput = fitLength(
    await hashBytes(keyHashAlgo, concatBytes(h, BLOCK_VERIFIER_INPUT)),
    keyByteLen
  );
  const kVerifierValue = fitLength(
    await hashBytes(keyHashAlgo, concatBytes(h, BLOCK_VERIFIER_VALUE)),
    keyByteLen
  );
  const kKeyValue = fitLength(
    await hashBytes(keyHashAlgo, concatBytes(h, BLOCK_KEY_VALUE)),
    keyByteLen
  );

  const ivKey = fitLength(keySalt, Number(encKey.blockSize || 16));

  // 비밀번호 일치 검증
  const verifierInput = await aesCbcDecryptNoPad(
    kVerifierInput,
    ivKey,
    base64ToBytes(encKey.encryptedVerifierHashInput)
  );
  const verifierHashExpected = await aesCbcDecryptNoPad(
    kVerifierValue,
    ivKey,
    base64ToBytes(encKey.encryptedVerifierHashValue)
  );
  const verifierHashActual = await hashBytes(keyHashAlgo, verifierInput);

  for (let i = 0; i < hashSize; i++) {
    if (verifierHashActual[i] !== verifierHashExpected[i]) {
      const err = new Error('엑셀 비밀번호가 일치하지 않습니다. 비밀번호를 다시 확인해 주세요.');
      err.code = 'WRONG_PASSWORD';
      throw err;
    }
  }

  // 실제 패키지 암호키 복호화
  const packageKeyFull = await aesCbcDecryptNoPad(
    kKeyValue,
    ivKey,
    base64ToBytes(encKey.encryptedKeyValue)
  );
  const pkgKeyLen = Number(keyData.keyBits || 256) / 8;
  const packageKey = packageKeyFull.subarray(0, pkgKeyLen);

  // EncryptedPackage 4096바이트 청크 단위 복호화
  const pkgDv = new DataView(pkgBytes.buffer, pkgBytes.byteOffset, pkgBytes.byteLength);
  const totalSize = pkgDv.getUint32(0, true); // 하위 32비트 (일반 엑셀 수십 MB 이내)
  const pkgSalt = base64ToBytes(keyData.saltValue);
  const pkgHashAlgo = keyData.hashAlgorithm || 'SHA512';
  const pkgBlockSize = Number(keyData.blockSize || 16);

  const encryptedStream = pkgBytes.subarray(8);
  const decryptedChunks = [];
  let segmentIndex = 0;

  for (let offset = 0; offset < encryptedStream.length; offset += 4096) {
    const chunk = encryptedStream.subarray(offset, Math.min(offset + 4096, encryptedStream.length));
    const segIvHash = await hashBytes(pkgHashAlgo, concatBytes(pkgSalt, uint32LE(segmentIndex)));
    const segIv = fitLength(segIvHash, pkgBlockSize);
    const decChunk = await aesCbcDecryptNoPad(packageKey, segIv, chunk);
    decryptedChunks.push(decChunk);
    segmentIndex++;
  }

  const fullDecrypted = concatBytes(...decryptedChunks);
  return fullDecrypted.subarray(0, totalSize);
}
