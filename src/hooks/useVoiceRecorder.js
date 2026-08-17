import { useRef, useState, useCallback } from "react";
import {
  pickRecorderMimeType,
  audioExtensionForMime,
  prepareAudioFileForUpload,
} from "../lib/chatAudioUpload.js";

/**
 * تسجيل صوت من الميكروفون ثم استدعاء onSendFile(File جاهز للرفع).
 */
export function useVoiceRecorder({ canRecord, onSendFile, onError }) {
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const mediaRecorderRef = useRef(null);
  const recordStreamRef = useRef(null);
  const recordChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const mimeTypeRef = useRef("");

  const cleanup = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recordStreamRef.current?.getTracks?.().forEach((t) => t.stop());
    recordStreamRef.current = null;
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecordSecs(0);
  }, []);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        if (recorder.state === "recording") recorder.requestData?.();
        recorder.stop();
      } catch {
        cleanup();
      }
    } else {
      cleanup();
    }
  }, [cleanup]);

  const startRecording = useCallback(async () => {
    if (recording) return;
    if (!canRecord?.()) return;

    if (!window.isSecureContext) {
      onError?.("التسجيل يحتاج فتح الموقع على HTTPS");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onError?.("المتصفح لا يدعم الوصول للميكروفون");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      onError?.("التسجيل الصوتي غير مدعوم في هذا المتصفح");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];

      const mimeType = pickRecorderMimeType();
      mimeTypeRef.current = mimeType;
      let recorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 64000 });
      } catch {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      }
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
      };

      recorder.onerror = () => {
        cleanup();
        onError?.("توقف التسجيل بسبب خطأ في الميكروفون");
      };

      recorder.onstop = () => {
        const chunks = [...recordChunksRef.current];
        const blobType = (recorder.mimeType || mimeTypeRef.current || "audio/webm").split(";")[0];
        cleanup();
        if (!chunks.length) {
          onError?.("التسجيل فارغ — جرّبي مرة أخرى");
          return;
        }
        const blob = new Blob(chunks, { type: blobType || "audio/webm" });
        if (blob.size < 200) {
          onError?.("التسجيل قصير جداً — جرّبي مرة أخرى");
          return;
        }
        const ext = audioExtensionForMime(blobType);
        const rawFile = new File([blob], `voice-${Date.now()}.${ext}`, {
          type: blob.type || blobType || "audio/webm",
        });
        (async () => {
          try {
            const file = await prepareAudioFileForUpload(rawFile);
            await onSendFile?.(file);
          } catch (err) {
            onError?.(err?.message || "فشل إرسال التسجيل");
          }
        })();
      };

      try {
        recorder.start(200);
      } catch {
        recorder.start();
      }
      setRecording(true);
      setRecordSecs(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSecs((s) => s + 1);
      }, 1000);
    } catch (err) {
      cleanup();
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        onError?.("اسمحي بالوصول للميكروفون من إعدادات المتصفح");
      } else if (name === "NotFoundError") {
        onError?.("لا يوجد ميكروفون متصل بالجهاز");
      } else {
        onError?.(err?.message ? `تعذر التسجيل: ${err.message}` : "تعذر بدء التسجيل");
      }
    }
  }, [recording, canRecord, cleanup, onError, onSendFile]);

  return { recording, recordSecs, startRecording, stopRecording };
}
