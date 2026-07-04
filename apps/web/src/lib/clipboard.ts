/**
 * Copy text to the clipboard, working even outside a secure context.
 *
 * `navigator.clipboard` is undefined on plain-http origins (e.g. a self-hosted
 * app reached by LAN IP), which silently broke "click to copy" share/invite
 * links. Fall back to a hidden <textarea> + execCommand there.
 */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* permission denied / blocked — fall through to the legacy path */
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
  } finally {
    ta.remove();
  }
}
