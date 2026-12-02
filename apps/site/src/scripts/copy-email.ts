/* Progressive enhancement for zero-CLS email copy buttons on Resume and Contact. */
export function mountCopyEmail(root: ParentNode = document) {
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return;
  }
  const buttons = root.querySelectorAll<HTMLButtonElement>("[data-copy-email]");
  for (const btn of buttons) {
    btn.hidden = false;
    if (btn.dataset.copyBound === "true") continue;
    btn.dataset.copyBound = "true";
    const announce = btn.querySelector<HTMLElement>("[data-copy-announce]");
    let timer: number | undefined;
    btn.addEventListener("click", async () => {
      const email = btn.dataset.copyEmail;
      if (!email) return;
      try {
        await navigator.clipboard.writeText(email);
        btn.dataset.copied = "true";
        if (announce) announce.textContent = announce.dataset.doneText ?? "";
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          btn.dataset.copied = "false";
          if (announce) announce.textContent = "";
        }, 1800);
      } catch {
        btn.dataset.copied = "false";
      }
    });
  }
}
