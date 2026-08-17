const CHAT_TYPES = new Set(["message", "image", "audio", "url", "payment"]);

const MAP_LINK_RE = /https?:\/\/(?:www\.)?(?:google\.[^/\s]+\/maps\S+|maps\.google\.[^/\s]+\S*|maps\.app\.goo\.gl\/\S+|goo\.gl\/maps\/\S+)/i;

/**
 * يحدد type للرسالة: message | image | audio | url
 * يمكن تمرير type صراحةً، وإلا يُستنتج من المرفقات أو نص الرسالة.
 */
export function resolveChatMessageType({
  message = "",
  attachments = [],
  type,
} = {}) {
  const explicit = String(type ?? "").toLowerCase();
  if (CHAT_TYPES.has(explicit)) return explicit;

  const files = Array.isArray(attachments) ? attachments.filter(Boolean) : [];
  const hasAudio = files.some((f) => String(f?.type || "").startsWith("audio/"));
  const hasImage = files.some((f) => String(f?.type || "").startsWith("image/"));
  if (hasAudio) return "audio";
  if (hasImage) return "image";

  const text = String(message ?? "");
  if (MAP_LINK_RE.test(text) || /https?:\/\//i.test(text)) {
    return "url";
  }

  return "message";
}
