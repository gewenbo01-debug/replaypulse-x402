/**
 * 5-Chain EVM USDC/USDT Transfer Verifier + HMAC-SHA256 Kit Token + Pure-Node ZIP Builder.
 */

import crypto from "node:crypto";
import { EVM_PAYMENT_CHAINS, LICENSE_SIGNING_SECRET, PAY_TO_ADDRESS, PRICING } from "./config.js";
import { buildReplayKitFiles, buildSampleKitFiles } from "./kitFiles.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(files = buildReplayKitFiles(), rootDir = "replaypulse-idempotency-kit/") {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(`${rootDir}${file.name}`, "utf8");
    const dataBuf = Buffer.from(file.content, "utf8");
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5421, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, dataBuf);
    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function buildSampleZipBuffer() {
  return buildZipBuffer(buildSampleKitFiles(), "replaypulse-sample-kit/");
}

export function getKitManifest() {
  const files = buildReplayKitFiles();
  return {
    kitId: "replaypulse-idempotency-kit-v1.0",
    priceUsd: PRICING.kitUsd,
    filesCount: files.length,
    files: files.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.content, "utf8") })),
  };
}

export function signKitToken({ txHash, chain, symbol, amountUsd, ttlSec = 86400 * 30 }) {
  const payload = {
    txHash,
    chain,
    symbol,
    amountUsd,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", LICENSE_SIGNING_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyKitToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return { valid: false, reason: "Malformed kit token" };
  }
  const [encoded, sig] = token.split(".", 2);
  const expectedSig = crypto.createHmac("sha256", LICENSE_SIGNING_SECRET).update(encoded).digest("base64url");
  if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return { valid: false, reason: "Invalid token signature" };
  }
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: "Kit token expired" };
  }
  return { valid: true, payload };
}

export function evaluateTransferReceipt({ receipt, chainKey, minUsd = PRICING.kitUsd }) {
  if (!receipt || receipt.status !== "0x1") {
    return { ok: false, reason: "Transaction receipt failed or not mined yet." };
  }
  const chain = EVM_PAYMENT_CHAINS[chainKey];
  if (!chain) return { ok: false, reason: "Unsupported chain." };
  const targetTokens = Object.entries(chain.tokens).map(([sym, addr]) => ({
    sym,
    addr: addr.toLowerCase(),
  }));
  const expectedTo = PAY_TO_ADDRESS.toLowerCase().slice(2);

  for (const log of receipt.logs || []) {
    const tokenAddr = String(log.address || "").toLowerCase();
    const matchToken = targetTokens.find((t) => t.addr === tokenAddr);
    if (!matchToken) continue;
    if ((log.topics?.[0] || "").toLowerCase() !== TRANSFER_TOPIC) continue;
    const toTopic = String(log.topics?.[2] || "").toLowerCase();
    if (!toTopic.endsWith(expectedTo)) continue;
    const amountRaw = BigInt(log.data || "0x0");
    const amountUsd = Number(amountRaw) / 10 ** chain.decimals;
    if (amountUsd >= minUsd) {
      return { ok: true, symbol: matchToken.sym, amountUsd };
    }
  }
  return {
    ok: false,
    reason: `No >= $${minUsd} USDC/USDT transfer to ${PAY_TO_ADDRESS} found in receipt logs.`,
  };
}

export async function verifyOnChainStablecoinOrder({ chain = "base", txHash }, fetchFn = fetch) {
  const chainKey = String(chain || "").toLowerCase();
  const chainCfg = EVM_PAYMENT_CHAINS[chainKey];
  if (!chainCfg) {
    return { ok: false, status: 400, error: "Unsupported chain. Use base, arbitrum, polygon, ethereum, or optimism." };
  }
  if (!/^0x[a-fA-F0-9]{64}$/.test(String(txHash || "").trim())) {
    return { ok: false, status: 400, error: "Invalid transaction hash (must be 0x + 64 hex chars)." };
  }

  try {
    const res = await fetchFn(chainCfg.rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_getTransactionReceipt",
        params: [String(txHash).trim()],
      }),
    });
    const json = await res.json();
    const evaluation = evaluateTransferReceipt({ receipt: json?.result, chainKey });
    if (!evaluation.ok) {
      return { ok: false, status: 402, error: evaluation.reason };
    }
    const token = signKitToken({
      txHash: String(txHash).trim(),
      chain: chainKey,
      symbol: evaluation.symbol,
      amountUsd: evaluation.amountUsd,
    });
    return {
      ok: true,
      status: 200,
      chain: chainCfg.name,
      symbol: evaluation.symbol,
      amountUsd: evaluation.amountUsd,
      token,
      downloadUrl: `/api/download-kit?token=${encodeURIComponent(token)}`,
    };
  } catch (err) {
    return { ok: false, status: 502, error: `RPC verification failed: ${err.message}` };
  }
}
