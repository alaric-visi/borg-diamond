import { clamp } from "../core/math";

/** Encodes a stereo buffer as a 16-bit PCM WAV file, returned as base64. */
export function wavBase64(buf: AudioBuffer): string {
  const n = buf.length, ch = 2, sr = buf.sampleRate, bytes = 44 + n * ch * 2, dv = new DataView(new ArrayBuffer(bytes));
  const w = (o: number, s: string): void => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); dv.setUint32(4, bytes - 8, true); w(8, "WAVE"); w(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  w(36, "data"); dv.setUint32(40, n * ch * 2, true);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  for (let i = 0, o = 44; i < n; i++) {
    for (const d of [L, R]) { dv.setInt16(o, Math.round(clamp(d[i], -1, 1) * 32767), true); o += 2; }
  }
  const u8 = new Uint8Array(dv.buffer);
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
