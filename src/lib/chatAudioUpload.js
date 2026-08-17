/** امتدادات الصوت التي يقبلها رفع trip-chat / driver-sale-chat (Laravel mimes) */
export const API_AUDIO_EXTENSIONS = new Set([
  "mp3",
  "wav",
  "m4a",
  "aac",
  "ogg",
  "oga",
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

const UPLOAD_READY_EXTENSIONS = new Set([
  "wav",
  "mp3",
  "mpeg",
  "mpga",
  "m4a",
  "aac",
  "ogg",
  "oga",
  "opus",
  "amr",
  "3gp",
  "3gpp",
  "caf",
  "flac",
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

/** امتداد ملف الرفع من MIME (متوافق مع تحقق السيرفر — بدون webm) */
export function audioExtensionForMime(mime = "") {
  const base = String(mime || "").split(";")[0].trim().toLowerCase();
  if (!base || !base.startsWith("audio/")) return "wav";
  const sub = base.slice("audio/".length);
  if (sub === "webm") return "wav";
  if (sub === "mpeg" || sub === "mp3") return "mp3";
  if (sub === "mp4" || sub === "x-m4a" || sub === "m4a") return "m4a";
  if (sub === "wav" || sub === "x-wav") return "wav";
  if (sub === "ogg" || sub === "opus") return "ogg";
  if (sub === "aac") return "aac";
  if (sub === "amr") return "amr";
  if (sub === "3gpp" || sub === "3gp") return "3gp";
  if (sub === "caf") return "caf";
  if (sub === "flac") return "flac";
  const cleaned = sub.replace(/[^a-z0-9]/g, "");
  return UPLOAD_READY_EXTENSIONS.has(cleaned) ? cleaned : "wav";
}

export function pickRecorderMimeType() {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
  // webm/ogg يُحوَّلان إلى wav بشكل موثوق؛ mp4 من المتصفح غالباً يُرفض من Laravel كـ m4a
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/ogg",
    "audio/mp4",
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
  if (!arrayBuffer || arrayBuffer.byteLength < 44) {
    throw new Error("ملف الصوت فارغ أو تالف");
  }
  const ctx = new AudioContext();
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    const copy = arrayBuffer.slice(0);
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(copy);
    } catch {
      decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    }
    const wavBlob = encodeWavBlob(decoded, { sampleRate: 16000 });
    const name = withExtension(file.name, "wav");
    return new File([wavBlob], name, { type: "audio/wav", lastModified: Date.now() });
  } catch {
    throw new Error("تعذر تحويل التسجيل إلى wav — جرّبي مرة أخرى أو متصفحاً آخر");
  } finally {
    await ctx.close().catch(() => {});
  }
}

/** تسجيل من الميكروفون في الواجهة (voice-1739….wav) */
export function isBrowserVoiceRecording(file) {
  return /^voice-\d+\./i.test(String(file?.name || ""));
}

/** امتدادات الصوت التي يقبلها Laravel في attachments.0 (من رسالة التحقق) */
const LARAVEL_AUDIO_MIMES = new Set([
  "mp3",
  "wav",
  "ogg",
  "oga",
  "opus",
  "m4a",
  "aac",
]);

function needsWavConversion(file) {
  const mime = String(file?.type || "").toLowerCase();
  const ext = fileExtension(file);
  if (isBrowserVoiceRecording(file)) return true;
  if (mime.includes("webm") || ext === "webm") return true;
  if (mime.includes("mp4") || ext === "mp4") return true;
  if (mime === "application/octet-stream") return true;
  if (ext && !LARAVEL_AUDIO_MIMES.has(ext)) return true;
  if (!ext && mime.startsWith("audio/")) {
    const sub = mime.split(";")[0].replace("audio/", "");
    if (!LARAVEL_AUDIO_MIMES.has(sub)) return true;
  }
  return false;
}

function renameAudioFile(file, ext, mime) {
  const safeExt = UPLOAD_READY_EXTENSIONS.has(ext) ? ext : "wav";
  const safeMime =
    mime && mime.startsWith("audio/") && !mime.includes("webm")
      ? mime.split(";")[0]
      : safeExt === "m4a"
        ? "audio/mp4"
        : `audio/${safeExt === "mpga" ? "mpeg" : safeExt}`;
  const name = withExtension(file.name, safeExt);
  return new File([file], name, {
    type: safeMime,
    lastModified: file.lastModified ?? Date.now(),
  });
}

/**
 * يضبط ملف الصوت للرفع. تسجيل المتصفح (webm) يُحوَّل إلى wav لأن الـ API لا يقبل webm.
 */
export async function prepareAudioFileForUpload(file) {
  if (!file || !isAudioFile(file)) return file;

  if (needsWavConversion(file)) {
    return convertToWavFile(file);
  }

  const mime = String(file.type || "audio/wav").split(";")[0].toLowerCase();
  const ext = fileExtension(file) || audioExtensionForMime(mime);
  if (fileExtension(file) === ext && mime.startsWith("audio/") && !mime.includes("webm")) {
    return file;
  }
  return renameAudioFile(file, ext, mime);
}

export function audioUploadFileName(file, index = 0) {
  const mime = String(file?.type || "");
  const ext = audioExtensionForMime(mime);
  const safeExt = UPLOAD_READY_EXTENSIONS.has(ext) ? ext : "wav";
  return file?.name || `voice-${index + 1}.${safeExt}`;
}
