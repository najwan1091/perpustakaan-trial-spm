// Modal pembaca fail skrin penuh. Modul ini tidak mengubah hash; navigasi diurus oleh app.js.

import { downloadUrl, previewUrl, thumbnailUrl } from "./library.js";
import { openPdf } from "./pdf-viewer.js";
import { h, icon, kindIcon, openDownload } from "./ui.js";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

let active = null;
let sessionCounter = 0;

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT", "AUDIO", "VIDEO"].includes(target.tagName);
}

function getFocusable(modal) {
  return Array.from(modal.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return false;
    // Iframe tertanam cross-origin menggunakan tabindex=-1 supaya Tab tidak terlepas ke dokumen luarnya;
    // pengguna masih boleh mengklik pratonton dan butang Muat turun/tutup kekal dalam kitaran fokus.
    if (el.tabIndex < 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    return el.getClientRects().length > 0;
  });
}

function stopMedia(modal) {
  for (const media of modal.querySelectorAll("audio, video")) {
    try {
      media.pause();
      media.removeAttribute("src");
      media.load();
    } catch {
      // abaikan
    }
  }
}

export function isViewerOpen() {
  return Boolean(active && active.modal && active.modal.isConnected);
}

export function closeViewer({ restoreFocus = true } = {}) {
  const current = active;
  if (!current) return;
  active = null;

  if (current.keyHandler) {
    document.removeEventListener("keydown", current.keyHandler);
    current.keyHandler = null;
  }

  if (current.mediaTimer !== null) {
    window.clearTimeout(current.mediaTimer);
    current.mediaTimer = null;
  }

  if (current.modal) {
    stopMedia(current.modal);
    current.modal.remove();
  }

  if (current.pdfController) {
    try {
      current.pdfController.destroy();
    } catch {
      // abaikan
    }
    current.pdfController = null;
  }

  document.documentElement.classList.remove("modal-open");
  document.body.classList.remove("modal-open");

  if (restoreFocus) {
    const target = current.lastFocused;
    if (target instanceof HTMLElement && target.isConnected) {
      try {
        target.focus({ preventScroll: true });
      } catch {
        // abaikan
      }
    }
  }
}

function createKeyHandler(session) {
  return (event) => {
    if (!active || active.id !== session.id) return;

    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      session.onClose();
      return;
    }

    if (event.key === "Tab") {
      const modal = active.modal;
      const focusable = getFocusable(modal);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (event.shiftKey) {
        if (current === first || !modal.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !modal.contains(current)) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    const controller = active.pdfController;
    if (!controller || isEditableTarget(event.target)) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      controller.next();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      controller.prev();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      controller.zoomIn();
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      controller.zoomOut();
    }
  };
}

function renderUnsupported(body, file) {
  body.className = "viewer-body viewer-body-plain";
  body.replaceChildren(
    h(
      "div",
      { class: "viewer-unsupported", dataset: { viewerUnsupported: "" } },
      h("span", { class: "viewer-unsupported-icon", attrs: { "aria-hidden": "true" } }, kindIcon(file.kind)),
      h("p", { class: "viewer-unsupported-text", text: "Pratonton tidak tersedia untuk fail ini." }),
      h("p", { class: "viewer-unsupported-name", text: file.name }),
      h(
        "button",
        {
          class: "btn btn-primary viewer-unsupported-download",
          dataset: { downloadId: file.id },
          attrs: { type: "button", "aria-label": `Muat turun ${file.name}` },
        },
        icon("download"),
        h("span", { text: "Muat turun" }),
      ),
    ),
  );
}

function renderPreviewFallback(session, body, file, message) {
  session.pdfController = null;
  body.className = "viewer-body viewer-body-fallback";
  body.replaceChildren(
    h(
      "div",
      { class: "viewer-fallback", attrs: { id: "viewer-fallback" } },
      h("p", { class: "viewer-fallback-message", text: message }),
      h(
        "div",
        { class: "viewer-frame-wrap" },
        h("iframe", {
          class: "viewer-frame",
          attrs: {
            id: "viewer-frame",
            src: previewUrl(file.id),
            title: `Pratonton ${file.name}`,
            tabindex: "-1",
            allowfullscreen: "",
            referrerpolicy: "no-referrer",
          },
        }),
      ),
    ),
  );
}

function renderPdfFallback(session, body, file) {
  renderPreviewFallback(
    session,
    body,
    file,
    "Pratonton PDF tidak dapat dimuatkan. Cuba pratonton sandaran di bawah atau muat turun fail.",
  );
}

function startAudio(session, body, file) {
  body.className = "viewer-body viewer-body-audio";
  const audio = h("audio", {
    class: "viewer-audio",
    attrs: {
      id: "viewer-audio",
      controls: "",
      preload: "metadata",
      src: downloadUrl(file.id),
      "aria-label": `Pemain audio ${file.name}`,
    },
  });

  body.replaceChildren(
    h(
      "div",
      { class: "viewer-audio-card" },
      h("span", { class: "viewer-audio-icon", attrs: { "aria-hidden": "true" } }, icon("audio")),
      h("p", { class: "viewer-audio-name", text: file.name }),
      h("p", { class: "viewer-audio-hint", text: "Tekan play untuk mendengar." }),
      audio,
    ),
  );

  let fellBack = false;
  const fallback = () => {
    if (fellBack) return;
    if (!active || active.id !== session.id) return;
    fellBack = true;
    if (session.mediaTimer !== null) {
      window.clearTimeout(session.mediaTimer);
      session.mediaTimer = null;
    }
    // Pelayar kadangkala menyekat fail media terus rentas tapak; pemain Drive kekal dalam modal.
    renderPreviewFallback(
      session,
      body,
      file,
      "Pemain audio tidak dapat dimuatkan. Cuba pemain sandaran di bawah atau muat turun fail.",
    );
  };

  audio.addEventListener("error", fallback);
  session.mediaTimer = window.setTimeout(() => {
    session.mediaTimer = null;
    if (audio.readyState === 0) fallback();
  }, 12000);
}

function startImage(session, body, file) {
  body.className = "viewer-body viewer-body-image";
  const image = h("img", {
    class: "viewer-image",
    attrs: {
      id: "viewer-image",
      src: thumbnailUrl(file.id),
      alt: file.name,
      decoding: "async",
    },
  });
  body.replaceChildren(h("figure", { class: "viewer-figure" }, image));

  image.addEventListener("error", () => {
    if (!active || active.id !== session.id) return;
    body.className = "viewer-body viewer-body-plain";
    body.replaceChildren(
      h(
        "div",
        { class: "viewer-unsupported" },
        h("span", { class: "viewer-unsupported-icon", attrs: { "aria-hidden": "true" } }, kindIcon(file.kind)),
        h("p", { class: "viewer-unsupported-text", dataset: { viewerError: "" }, text: "Gambar tidak dapat dimuatkan." }),
        h("p", { class: "viewer-unsupported-name", text: file.name }),
      ),
    );
  });
}

function startSlides(body, file) {
  body.className = "viewer-body viewer-body-slides";
  body.replaceChildren(
    h(
      "div",
      { class: "viewer-frame-wrap viewer-slides-wrap" },
      h("iframe", {
        class: "viewer-frame",
        attrs: {
          id: "viewer-frame",
          src: previewUrl(file.id),
          title: `Pratonton ${file.name}`,
          tabindex: "-1",
          allowfullscreen: "",
          referrerpolicy: "no-referrer",
        },
      }),
    ),
  );
}

function startPdf(session, body, file) {
  body.className = "viewer-body viewer-body-pdf";

  const previousButton = h(
    "button",
    {
      class: "pdf-tool",
      attrs: {
        id: "pdf-prev",
        type: "button",
        "aria-label": "Halaman sebelumnya",
        title: "Halaman sebelumnya",
        disabled: true,
      },
    },
    icon("chevronLeft"),
  );
  const pageInfo = h("span", {
    class: "pdf-page-info",
    text: "1 / –",
    attrs: { id: "pdf-page-info", "aria-live": "polite" },
  });
  const nextButton = h(
    "button",
    {
      class: "pdf-tool",
      attrs: {
        id: "pdf-next",
        type: "button",
        "aria-label": "Halaman seterusnya",
        title: "Halaman seterusnya",
        disabled: true,
      },
    },
    icon("chevronRight"),
  );
  const zoomOutButton = h(
    "button",
    {
      class: "pdf-tool",
      attrs: {
        id: "pdf-zoom-out",
        type: "button",
        "aria-label": "Zum keluar",
        title: "Zum keluar",
        disabled: true,
      },
    },
    icon("minus"),
  );
  const zoomInfo = h("span", {
    class: "pdf-zoom-info",
    text: "100%",
    attrs: { id: "pdf-zoom-info", "aria-live": "polite" },
  });
  const zoomInButton = h(
    "button",
    {
      class: "pdf-tool",
      attrs: {
        id: "pdf-zoom-in",
        type: "button",
        "aria-label": "Zum masuk",
        title: "Zum masuk",
        disabled: true,
      },
    },
    icon("plus"),
  );
  const fitButton = h(
    "button",
    {
      class: "pdf-tool pdf-tool-fit",
      attrs: {
        id: "pdf-fit",
        type: "button",
        "aria-label": "Muat lebar",
        title: "Muat lebar",
        disabled: true,
      },
    },
    icon("fit"),
    h("span", { class: "pdf-fit-label", text: "Muat lebar" }),
  );

  const toolbar = h(
    "div",
    {
      class: "pdf-toolbar",
      attrs: { id: "pdf-toolbar", role: "toolbar", "aria-label": "Alat pembaca PDF" },
    },
    h("div", { class: "pdf-toolbar-group" }, previousButton, pageInfo, nextButton),
    h("div", { class: "pdf-toolbar-group" }, zoomOutButton, zoomInfo, zoomInButton, fitButton),
  );

  const status = h("p", {
    class: "pdf-status",
    text: "Memuatkan PDF…",
    attrs: { id: "pdf-status", role: "status" },
  });
  const pagesContainer = h("div", {
    class: "pdf-pages",
    attrs: { id: "pdf-pages", "aria-label": "Halaman PDF" },
  });

  body.replaceChildren(h("div", { class: "viewer-pdf" }, toolbar, status, pagesContainer));

  const controls = [previousButton, nextButton, zoomOutButton, zoomInButton, fitButton];
  const enableControls = () => {
    for (const button of controls) button.disabled = false;
    status.hidden = true;
  };

  previousButton.addEventListener("click", () => session.pdfController?.prev());
  nextButton.addEventListener("click", () => session.pdfController?.next());
  zoomOutButton.addEventListener("click", () => session.pdfController?.zoomOut());
  zoomInButton.addEventListener("click", () => session.pdfController?.zoomIn());
  fitButton.addEventListener("click", () => session.pdfController?.fitWidth());

  function onPdfState(state) {
    if (!active || active.id !== session.id) return;
    const total = state.pageCount ?? "–";
    pageInfo.textContent = `${state.page ?? 1} / ${total}`;
    zoomInfo.textContent = `${state.zoomPercent ?? 100}%`;
    if (state.ready) enableControls();
  }

  openPdf({ container: pagesContainer, file, onState: onPdfState })
    .then((controller) => {
      if (!active || active.id !== session.id) {
        try {
          controller.destroy();
        } catch {
          // abaikan
        }
        return;
      }
      session.pdfController = controller;
    })
    .catch((error) => {
      if (!active || active.id !== session.id) return;
      if (error?.name === "AbortError") return;
      console.error("PDF gagal dimuatkan:", error);
      renderPdfFallback(session, body, file);
    });
}

/**
 * Buka modal pembaca untuk fail. onClose dipanggil apabila pengguna menekan Esc atau butang tutup.
 */
export async function openViewer({ file, pathNames = [], onClose } = {}) {
  if (!file) return;
  if (active) closeViewer({ restoreFocus: false });

  const lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const modalRoot = document.getElementById("modal-root");
  if (!modalRoot) return;

  const session = {
    id: ++sessionCounter,
    file,
    lastFocused,
    onClose: typeof onClose === "function" ? onClose : () => closeViewer(),
    modal: null,
    pdfController: null,
    keyHandler: null,
    mediaTimer: null,
  };

  const closeButton = h(
    "button",
    {
      class: "viewer-close",
      attrs: { id: "viewer-close", type: "button", "aria-label": "Tutup pembaca", title: "Tutup pembaca" },
    },
    icon("close"),
  );
  const downloadButton = h(
    "button",
    {
      class: "viewer-download",
      dataset: { downloadId: file.id },
      attrs: {
        id: "viewer-download",
        type: "button",
        "aria-label": `Muat turun ${file.name}`,
        title: `Muat turun ${file.name}`,
      },
    },
    icon("download"),
    h("span", { text: "Muat turun" }),
  );
  const shareButton = h(
    "button",
    {
      class: "viewer-icon-button",
      dataset: { shareType: "file", shareId: file.id, shareName: file.name },
      attrs: {
        id: "viewer-share",
        type: "button",
        "aria-label": `Kongsi ${file.name}`,
        title: `Kongsi ${file.name}`,
      },
    },
    icon("share"),
  );
  const copyButton = h(
    "button",
    {
      class: "viewer-icon-button",
      dataset: { copyType: "file", copyId: file.id, copyName: file.name },
      attrs: {
        id: "viewer-copy-link",
        type: "button",
        "aria-label": `Salin pautan ${file.name}`,
        title: `Salin pautan ${file.name}`,
      },
    },
    icon("link"),
  );
  const pathText = pathNames.length > 0 ? pathNames.join(" / ") : "Utama";
  const bar = h(
    "div",
    { class: "viewer-bar" },
    closeButton,
    h(
      "div",
      { class: "viewer-heading" },
      h("h2", { class: "viewer-title", text: file.name, attrs: { id: "viewer-title" } }),
      h("p", { class: "viewer-path", text: pathText }),
    ),
    shareButton,
    copyButton,
    downloadButton,
  );
  const body = h("div", { class: "viewer-body viewer-body-plain", attrs: { id: "viewer-body" } });
  const modal = h(
    "div",
    {
      class: "viewer",
      attrs: {
        id: "viewer",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "viewer-title",
        tabindex: "-1",
      },
    },
    bar,
    body,
  );
  session.modal = modal;

  closeButton.addEventListener("click", (event) => {
    event.preventDefault();
    if (active && active.id === session.id) session.onClose();
  });
  downloadButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openDownload(file);
  });

  active = session;
  modalRoot.replaceChildren(modal);
  document.documentElement.classList.add("modal-open");
  document.body.classList.add("modal-open");
  session.keyHandler = createKeyHandler(session);
  document.addEventListener("keydown", session.keyHandler);
  closeButton.focus({ preventScroll: true });

  switch (file.kind) {
    case "pdf":
      startPdf(session, body, file);
      break;
    case "audio":
      startAudio(session, body, file);
      break;
    case "image":
      startImage(session, body, file);
      break;
    case "slides":
      startSlides(body, file);
      break;
    default:
      renderUnsupported(body, file);
  }
}
