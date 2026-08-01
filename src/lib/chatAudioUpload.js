/** امتدادات الصوت التي يقبلها رفع trip-chat / driver-sale-chat (Laravel mimes) */
export const API_AUDIO_EXTENSIONS = new Set([
  "mp3",
  "wav",
  "m4a",
  "aac",
  "ogg",
  "opus",
  "amr",
  "mp4",
  "mpeg",
  "mpga",
  "3gp",
  "3gpp",
  "caf",
  "flac",
  "wma",
]);

export function isAudioFile(file) {
  if (!file) return false;
  const mime = String(file.type || "").toLowerCase();
  if (mime.startsWith("audio/")) return true;
  const ext = fileExtension(file);
  return ext ? API_AUDIO_EXTENSIONS.has(ext) : false;
}

export function fileExtension(file) {
  const name = String(file?.name || "");
  const m = name.match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toLowerCase() : "";
}

/** امتداد ملف الرفع من MIME (متوافق مع تحقق السيرفر) */
export function audioExtensionForMime(mime = "") {
  const base = String(mime || "").split(";")[0].trim().toLowerCase();
  if (!base || !base.startsWith("audio/")) return "m4a";
  const sub = base.slice("audio/".length);
  if (sub === "webm") return "webm";
  if (sub === "mpeg" || sub === "mp3") return "mp3";
  if (sub === "mp4" || sub === "x-m4a" || sub === "m4a") return "m4a";
  if (sub === "wav" || sub === "x-wav") return "wav";
  if (sub === "ogg" || sub === "opus") return "ogg";
  if (sub === "aac") return "aac";
  if (sub === "amr") return "amr";
  if (sub === "3gpp" || sub === "3gp") return "3gp";
  if (sub === "caf") return "caf";
  if (sub === "flac") return "flac";
  return sub.replace(/[^a-z0-9]/g, "") || "m4a";
}

export function pickRecorderMimeType() {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
  const candidates = [
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/ogg",
    "audio/aac",
    "audio/mpeg",
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

function withExtension(name, ext) {
  const base = String(name || "voice").replace(/\.[a-z0-9]+$/i, "");
  return `${base}.${ext}`;
}

function encodeWavBlob(audioBuffer, { sampleRate = 16000 } = {}) {
  const channels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const targetRate = sampleRate > 0 ? sampleRate : audioBuffer.sampleRate;
  const ratio = audioBuffer.sampleRate / targetRate;
  const outSamples = Math.max(1, Math.floor(length / ratio));
  const bitsPerSample = 16;
  const blockAlign = bitsPerSample / 8;
  const byteRate = targetRate * blockAlign;
  const dataSize = outSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : null;
  let offset = 44;
  for (let i = 0; i < outSamples; i++) {
    const src = Math.min(length - 1, Math.floor(i * ratio));
    let sample = ch0[src];
    if (ch1) sample = (sample + ch1[src]) / 2;
    sample = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

async function convertToWavFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const wavBlob = encodeWavBlob(decoded, { sampleRate: 16000 });
    const name = withExtension(file.name, "wav");
    return new File([wavBlob], name, { type: "audio/wav", lastModified: Date.now() });
  } finally {
    await ctx.close().catch(() => {});
  }
}

function needsWavConversion(file) {
  const mime = String(file?.type || "").toLowerCase();
  const ext = fileExtension(file);
  if (mime.includes("webm") || ext === "webm") return true;
  if (ext && !API_AUDIO_EXTENSIONS.has(ext)) return true;
  if (!ext && mime.startsWith("audio/") && mime.includes("webm")) return true;
  return false;
}

/**
 * يضبط اسم/امتداد الملف للرفع. webm (تسجيل Chrome/Edge) يُحوَّل إلى wav لأن الـ API لا يقبل webm.
 */
export async function prepareAudioFileForUpload(file) {
  if (!file || !isAudioFile(file)) return file;

  if (needsWavConversion(file)) {
    try {
      return await convertToWavFile(file);
    } catch {
      // fallback: امتداد wav مع نفس البيانات أحياناً يمرّ إن فشل فك الترميز
    }
  }

  const mime = String(file.type || "audio/m4a").split(";")[0];
  const ext = audioExtensionForMime(mime);
  const safeExt = API_AUDIO_EXTENSIONS.has(ext) ? ext : "m4a";
  if (fileExtension(file) === safeExt) return file;

  const name = withExtension(file.name, safeExt);
  return new File([file], name, {
    type: mime.startsWith("audio/") ? mime : `audio/${safeExt === "m4a" ? "mp4" : safeExt}`,
    lastModified: file.lastModified ?? Date.now(),
  });
}

export function audioUploadFileName(file, index = 0) {
  const mime = String(file?.type || "");
  const ext = audioExtensionForMime(mime);
  const safeExt = API_AUDIO_EXTENSIONS.has(ext) ? ext : "wav";
  return file?.name || `voice-${index + 1}.${safeExt}`;
}
