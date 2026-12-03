/* Small, local QR encoder for short login links and TOTP setup URIs.
   Byte mode, error correction L, QR versions 5–6. No value is sent to a third party. */
(() => {
  const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
  let v = 1;
  for (let i = 0; i < 255; i++) { GF_EXP[i] = v; GF_LOG[v] = i; v <<= 1; if (v & 0x100) v ^= 0x11d; }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  const mul = (a, b) => a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;

  function reedSolomon(data, count) {
    let generator = [1];
    for (let i = 0; i < count; i++) {
      const next = new Array(generator.length + 1).fill(0);
      for (let j = 0; j < generator.length; j++) { next[j] ^= generator[j]; next[j + 1] ^= mul(generator[j], GF_EXP[i]); }
      generator = next;
    }
    const result = [...data, ...new Array(count).fill(0)];
    for (let i = 0; i < data.length; i++) {
      const factor = result[i];
      if (factor) for (let j = 0; j < generator.length; j++) result[i + j] ^= mul(generator[j], factor);
    }
    return result.slice(data.length);
  }

  function codewords(bytes, version) {
    const capacity = version === 5 ? 108 : 136, ecc = version === 5 ? 26 : 18;
    const bits = [];
    const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
    put(4, 4); put(bytes.length, 8); for (const byte of bytes) put(byte, 8);
    for (let i = 0; i < Math.min(4, capacity * 8 - bits.length); i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((n, bit) => (n << 1) | bit, 0));
    for (let pad = 0; data.length < capacity; pad++) data.push(pad % 2 ? 0x11 : 0xec);
    if (version === 5) return [...data, ...reedSolomon(data, 26)];
    const blocks = [data.slice(0, 68), data.slice(68, 136)], checks = blocks.map(block => reedSolomon(block, ecc)), out = [];
    for (let i = 0; i < 68; i++) for (const block of blocks) out.push(block[i]);
    for (let i = 0; i < ecc; i++) for (const block of checks) out.push(block[i]);
    return out;
  }

  function makeMatrix(bytes, version) {
    const size = 17 + 4 * version, modules = Array.from({ length: size }, () => new Array(size).fill(false)), reserved = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { modules[y][x] = !!dark; reserved[y][x] = true; } };
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d <= 3 && d !== 2); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    for (let i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    const align = version === 5 ? [6, 30] : [6, 34];
    for (const cy of align) for (const cx of align) {
      if (reserved[cy][cx]) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    // Reserve both format-information copies and the fixed dark module before data placement.
    for (let i = 0; i <= 5; i++) set(8, i, false);
    set(8, 7, false); set(8, 8, false); set(7, 8, false);
    for (let i = 9; i < 15; i++) set(14 - i, 8, false);
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, false);
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, false);
    set(8, size - 8, true);

    const words = codewords(bytes, version), dataBits = [];
    for (const word of words) for (let bit = 7; bit >= 0; bit--) dataBits.push((word >>> bit) & 1);
    let bitIndex = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let vert = 0; vert < size; vert++) {
        const y = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          if (!reserved[y][x]) {
            const bit = dataBits[bitIndex++] || 0;
            modules[y][x] = !!(bit ^ (((x + y) % 2) === 0 ? 1 : 0));
          }
        }
      }
    }
    // Format: error correction L (01), mask 0; BCH remainder and fixed XOR mask.
    const formatData = 1 << 3, remStart = formatData << 10;
    let rem = formatData;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const format = (remStart | rem) ^ 0x5412;
    const formatBit = i => ((format >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) modules[i][8] = formatBit(i);
    modules[7][8] = formatBit(6); modules[8][8] = formatBit(7); modules[8][7] = formatBit(8);
    for (let i = 9; i < 15; i++) modules[8][14 - i] = formatBit(i);
    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = formatBit(i);
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = formatBit(i);
    modules[size - 8][8] = true;
    return modules;
  }

  function svg(text) {
    const bytes = [...new TextEncoder().encode(String(text))];
    const version = bytes.length <= 106 ? 5 : bytes.length <= 134 ? 6 : 0;
    if (!version) throw new Error('O conteúdo do QR é longo demais.');
    const matrix = makeMatrix(bytes, version), size = matrix.length, quiet = 4, commands = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (matrix[y][x]) commands.push(`M${x + quiet} ${y + quiet}h1v1h-1z`);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + quiet * 2} ${size + quiet * 2}" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="${commands.join('')}" fill="#101312" shape-rendering="crispEdges"/></svg>`;
  }
  window.SmokeQR = Object.freeze({ svg });
})();
