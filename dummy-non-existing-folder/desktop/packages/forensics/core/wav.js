/**
 * Build a tiny PCM WAV as a data: URL so the Preview tab's audio controls actually play the evidence recording.
 * Deterministic from the tone and length; capped short to keep the URL small. Returns a string, no DOM.
 */
export function toneWavDataUrl(freq = 440, seconds = 2, { sampleRate = 8000 } = {}) {
  const duration = Math.min(seconds, 3);
  const samples = Math.floor(sampleRate * duration);
  const dataBytes = samples * 2; // 16-bit mono
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples; i++) {
    // Gentle fade in/out so it does not click, and a slight vibrato so it reads as a voicemail, not a test tone.
    const t = i / sampleRate;
    const env = Math.min(1, t * 4, (duration - t) * 4);
    const wobble = 1 + 0.015 * Math.sin(2 * Math.PI * 5 * t);
    const value = Math.sin(2 * Math.PI * freq * wobble * t) * env * 0.35;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, value)) * 0x7fff, true);
  }
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}
