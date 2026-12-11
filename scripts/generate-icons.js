import fs from 'node:fs';
import zlib from 'node:zlib';

// Minimal PNG generator in pure Node without external dependencies
function createPng(width, height, drawFn) {
  const bytesPerPixel = 4;
  const rowSize = width * bytesPerPixel;
  const rawData = Buffer.alloc((rowSize + 1) * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * (rowSize + 1);
    rawData[rowOffset] = 0; // Filter type: None
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * bytesPerPixel;
      const [r, g, b, a] = drawFn(x, y, width, height);
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const deflated = zlib.deflateSync(rawData);

  // PNG Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // color type RGBA
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace
  const ihdrChunk = createChunk('IHDR', ihdrData);

  // IDAT chunk
  const idatChunk = createChunk('IDAT', deflated);

  // IEND chunk
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const length = data.length;
  const chunk = Buffer.alloc(8 + length + 4);
  chunk.writeUInt32BE(length, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);

  const crcData = Buffer.alloc(4 + length);
  crcData.write(type, 0, 4, 'ascii');
  data.copy(crcData, 4);
  const crc = crc32(crcData);
  chunk.writeUInt32BE(crc >>> 0, 8 + length);
  return chunk;
}

// CRC32 table
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return crc ^ 0xffffffff;
}

// Drawing function for Ruang Alika icon (warm paper palette #FFF9F2 with soft pink envelope & heart)
function drawAlikaIcon(x, y, w, h) {
  const nx = x / w;
  const ny = y / h;

  // Background: Warm paper #FFF9F2 (255, 249, 242)
  let r = 255;
  let g = 249;
  let b = 242;
  let a = 255;

  // Envelope bounds: nx: 0.18 to 0.82, ny: 0.28 to 0.78
  const inEnv = nx >= 0.18 && nx <= 0.82 && ny >= 0.28 && ny <= 0.78;
  const inLetterSlip = nx >= 0.26 && nx <= 0.74 && ny >= 0.18 && ny <= 0.40;

  if (inLetterSlip && !inEnv) {
    // White stationery paper
    r = 255; g = 255; b = 255;
    if (Math.abs(nx - 0.26) < 0.015 || Math.abs(nx - 0.74) < 0.015 || Math.abs(ny - 0.18) < 0.015) {
      r = 232; g = 215; b = 200; // border
    }
  }

  if (inEnv) {
    // Soft pastel pink #F8DDE5 (248, 221, 229)
    r = 248; g = 221; b = 229;

    // Envelope border
    if (Math.abs(nx - 0.18) < 0.018 || Math.abs(nx - 0.82) < 0.018 ||
        Math.abs(ny - 0.28) < 0.018 || Math.abs(ny - 0.78) < 0.018) {
      r = 233; g = 155; b = 180; // #E99BB4
    }

    // Envelope flap fold line V: from (0.18, 0.28) to (0.50, 0.55) to (0.82, 0.28)
    const flapDist1 = Math.abs((ny - 0.28) - (nx - 0.18) * (0.27 / 0.32));
    const flapDist2 = Math.abs((ny - 0.28) - (0.82 - nx) * (0.27 / 0.32));
    if ((flapDist1 < 0.012 && nx <= 0.5) || (flapDist2 < 0.012 && nx >= 0.5)) {
      r = 233; g = 155; b = 180;
    }
  }

  // Heart seal in center (0.50, 0.54)
  const hx = (nx - 0.50) * 1.5;
  const hy = -(ny - 0.54) * 1.5; // inverted y
  // Heart equation: (x^2 + y^2 - 0.05)^3 - x^2 * y^3 <= 0
  const f = Math.pow(hx * hx + hy * hy - 0.04, 3) - hx * hx * Math.pow(hy, 3);
  if (f <= 0) {
    r = 233; g = 155; b = 180; // #E99BB4 rose
  }

  return [r, g, b, a];
}

// Ensure public dir
if (!fs.existsSync('./public')) {
  fs.mkdirSync('./public', { recursive: true });
}

fs.writeFileSync('./public/pwa-192x192.png', createPng(192, 192, drawAlikaIcon));
fs.writeFileSync('./public/pwa-512x512.png', createPng(512, 512, drawAlikaIcon));
fs.writeFileSync('./public/pwa-maskable-512x512.png', createPng(512, 512, drawAlikaIcon));
fs.writeFileSync('./public/apple-touch-icon.png', createPng(180, 180, drawAlikaIcon));
fs.writeFileSync('./public/favicon.ico', createPng(32, 32, drawAlikaIcon));

console.log('PWA icon assets created successfully!');
