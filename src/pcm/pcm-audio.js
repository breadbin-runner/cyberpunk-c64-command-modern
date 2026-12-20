/* Local interchange format: unsigned 8-bit mono PCM; REU image starts at byte 0.
   The image contains sample data only, no C64 player or rate header. */
const PcmAudio = (() => {
  const MAX_INPUT = 64 * 1024 * 1024;
  const RATES = [8000, 11025, 16000, 22050, 32000, 44100, 48000];
  const CAPACITIES = [128, 256, 512, 1024, 2048, 4096, 8192, 16384].map(k => k * 1024);
  function readWav(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 44 || buffer.byteLength > MAX_INPUT) throw Error('Choose a WAV file up to 64 MiB.');
    const view = new DataView(buffer);
    const tag = at => String.fromCharCode(...new Uint8Array(buffer, at, 4));
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw Error('This is not a RIFF/WAVE file.');
    const end = view.getUint32(4, true) + 8;
    if (end > buffer.byteLength || end < 44) throw Error('The WAV file is incomplete.');
    let format, data;
    for (let at = 12; at + 8 <= end;) {
      const size = view.getUint32(at + 4, true), start = at + 8;
      if (start + size > end) throw Error('The WAV file is incomplete.');
      if (tag(at) === 'fmt ' && !format) {
        if (size < 16) throw Error('Invalid WAV format.');
        format = {kind: view.getUint16(start, true), channels: view.getUint16(start + 2, true), rate: view.getUint32(start + 4, true), block: view.getUint16(start + 12, true), bits: view.getUint16(start + 14, true)};
      }
      if (tag(at) === 'data' && !data) data = {start, size};
      at = start + size + (size % 2);
    }
    if (!format || !data) throw Error('WAV format or sample data is missing.');
    const {kind, channels, rate, block, bits} = format;
    if (!([1, 2].includes(channels)) || rate < 8000 || rate > 192000 || !((kind === 1 && [8, 16, 24, 32].includes(bits)) || (kind === 3 && bits === 32)) || block !== channels * bits / 8) throw Error('Use mono or stereo PCM WAV (8/16/24/32-bit) or 32-bit float WAV.');
    const count = data.size / block;
    if (!Number.isInteger(count) || count < 1 || count > 16000000) throw Error('WAV sample data is empty, invalid or too long.');
    const samples = new Float32Array(count);
    const planes = channels === 2 ? [new Float32Array(count), new Float32Array(count)] : null;
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        const at = data.start + i * block + c * bits / 8;
        let value;
        if (kind === 3) value = view.getFloat32(at, true);
        else if (bits === 8) value = (view.getUint8(at) - 128) / 128;
        else if (bits === 16) value = view.getInt16(at, true) / 32768;
        else if (bits === 24) { let n = view.getUint8(at) | view.getUint8(at + 1) << 8 | view.getUint8(at + 2) << 16; if (n & 0x800000) n -= 0x1000000; value = n / 8388608; }
        else value = view.getInt32(at, true) / 2147483648;
        if (!Number.isFinite(value)) throw Error('WAV contains invalid sample values.');
        value = Math.max(-1, Math.min(1, value));
        if (planes) planes[c][i] = value;
        sum += value;
      }
      samples[i] = sum / channels;
    }
    return {samples, planes, rate, channels, bits, duration: count / rate};
  }
  function quantize(samples, normalize) {
    let peak = 0;
    for (const sample of samples) { if (!Number.isFinite(sample)) throw Error('Invalid audio samples.'); peak = Math.max(peak, Math.abs(sample)); }
    const gain = normalize && peak > 0 ? 0.98 / peak : 1;
    const bytes = new Uint8Array(samples.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(samples[i] * gain * 128 + 128)));
    return bytes;
  }
  function wav(bytes, rate) {
    if (!RATES.includes(rate)) throw Error('Unsupported sample rate.');
    const output = new Uint8Array(44 + bytes.length + bytes.length % 2), view = new DataView(output.buffer);
    const write = (at, text) => [...text].forEach((char, i) => output[at + i] = char.charCodeAt(0));
    write(0, 'RIFF'); view.setUint32(4, output.length - 8, true); write(8, 'WAVE'); write(12, 'fmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate, true);
    view.setUint16(32, 1, true); view.setUint16(34, 8, true); write(36, 'data'); view.setUint32(40, bytes.length, true); output.set(bytes, 44);
    return output;
  }
  function reu(bytes, capacity) {
    if (!CAPACITIES.includes(capacity) || bytes.length > capacity) throw Error('The selection does not fit into the selected REU size.');
    const output = new Uint8Array(capacity); output.fill(128); output.set(bytes); return output;
  }
  function waveform(samples, bins = 700) {
    const points = [];
    for (let b = 0; b < bins; b++) {
      const start = Math.floor(b * samples.length / bins), end = Math.min(samples.length, Math.max(start + 1, Math.floor((b + 1) * samples.length / bins)));
      let low = 0, high = 0;
      for (let i = start; i < end; i++) { low = Math.min(low, samples[i]); high = Math.max(high, samples[i]); }
      points.push(`M${b},${60 - high * 54}V${60 - low * 54}`);
    }
    return points.join('');
  }
  return {MAX_INPUT, RATES, CAPACITIES, readWav, quantize, wav, reu, waveform};
})();
