// ============================================================================
//  CHESS GENESIS — Toasts & small modal helpers.
// ============================================================================

let toastHost: HTMLElement | null = null;

export function initToasts(parent: HTMLElement): void {
  toastHost = document.createElement("div");
  toastHost.className = "toast-host";
  parent.appendChild(toastHost);
}

export function toast(
  text: string,
  tone: "info" | "error" | "good" | "royal" = "info",
  duration = 3200
): void {
  if (!toastHost) return;
  const t = document.createElement("div");
  t.className = "toast toast-" + tone;
  t.textContent = text;
  toastHost.appendChild(t);
  requestAnimationFrame(() => t.classList.add("toast-show"));
  window.setTimeout(() => {
    t.classList.remove("toast-show");
    window.setTimeout(() => t.remove(), 350);
  }, duration);
}

export function copyText(text: string, okMsg = "Copied to clipboard."): void {
  const done = () => toast(okMsg, "good");
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallback());
  } else fallback();
  function fallback() {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch {
      toast("Copy failed — select the text manually.", "error");
    }
    ta.remove();
  }
}

export interface DialogButton {
  label: string;
  gold?: boolean;
  crimson?: boolean;
  act: () => void;
}

// Generic small confirm/choice dialog (takeback, draw offers, resign, …).
export function choiceDialog(
  title: string,
  body: string,
  buttons: DialogButton[]
): () => void {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay dialog-overlay";
  const panel = document.createElement("div");
  panel.className = "dialog-panel";
  panel.innerHTML = `<div class="dialog-title">${title}</div><div class="dialog-body">${body}</div><div class="dialog-actions"></div>`;
  const actions = panel.querySelector(".dialog-actions") as HTMLElement;
  const close = () => {
    overlay.classList.add("hidden");
    window.setTimeout(() => overlay.remove(), 150);
  };
  for (const b of buttons) {
    const btn = document.createElement("button");
    btn.className =
      "dialog-btn" + (b.gold ? " dialog-btn-gold" : "") + (b.crimson ? " dialog-btn-crimson" : "");
    btn.textContent = b.label;
    btn.addEventListener("click", () => {
      close();
      b.act();
    });
    actions.appendChild(btn);
  }
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  return close;
}
