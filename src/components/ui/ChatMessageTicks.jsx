/** علامتا صح الرسالة — شكل واتساب (مرسلة / مقروءة) */
export default function ChatMessageTicks({ read = false, className = "" }) {
  const title = read ? "تمت القراءة" : "تم الإرسال";

  if (read) {
    return (
      <svg
        className={`inline-block w-[16px] h-[11px] shrink-0 align-middle text-[#53bdeb] ${className}`}
        viewBox="0 0 16 11"
        fill="currentColor"
        aria-label={title}
        role="img"
      >
        <title>{title}</title>
        {/* صح يمين */}
        <path d="M15.15.4a.65.65 0 0 0-.9.12L7.7 8.55 5.35 6.2a.65.65 0 1 0-.92.92l2.85 2.85a.65.65 0 0 0 .96-.06L15.27 1.3A.65.65 0 0 0 15.15.4z" />
        {/* صح شمال (متداخل) */}
        <path d="M11.05.4a.65.65 0 0 0-.9.12L3.6 8.55 1.25 6.2a.65.65 0 1 0-.92.92l2.85 2.85a.65.65 0 0 0 .96-.06L11.17 1.3A.65.65 0 0 0 11.05.4z" />
      </svg>
    );
  }

  return (
    <svg
      className={`inline-block w-[11px] h-[11px] shrink-0 align-middle opacity-55 ${className}`}
      viewBox="0 0 12 11"
      fill="currentColor"
      aria-label={title}
      role="img"
    >
      <title>{title}</title>
      <path d="M11.05.4a.65.65 0 0 0-.9.12L3.6 8.55 1.25 6.2a.65.65 0 1 0-.92.92l2.85 2.85a.65.65 0 0 0 .96-.06L11.17 1.3A.65.65 0 0 0 11.05.4z" />
    </svg>
  );
}
