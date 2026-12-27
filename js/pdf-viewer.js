// Pembaca PDF dalam laman menggunakan PDF.js tempatan (dimuat malas).
// Halaman dilukis secara malas apabila hampir kelihatan; zum mengubah saiz dan melukis semula.

import { downloadUrl } from "./library.js";

let pdfjsPromise = null;

function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("../vendor/pdfjs/pdf.min.mjs")
      .then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "../vendor/pdfjs/pdf.worker.min.mjs",
          import.meta.url,
        ).href;
        return pdfjs;
      })
      .catch((error) => {
        pdfjsPromise = null;
        throw error;
      });
  }
  return pdfjsPromise;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
const PAGE_GAP = 14;
const NEAR_MARGIN = 600;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export async function openPdf({ container, file, onState = () => {} }) {
  if (!container) throw new Error("Bekas PDF diperlukan");
  if (!file) throw new Error("Fail PDF diperlukan");

  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    url: downloadUrl(file.id),
    withCredentials: false,
  });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  if (!pageCount) {
    throw new Error("PDF tidak mempunyai halaman");
  }

  let destroyed = false;
  let ready = false;
  let pageWidth = 0;
  let pageHeight = 0;
  let fitScale = 1;
  let zoomFactor = 1;
  let currentPage = 1;
  let lastStateKey = "";
  let scrollRaf = null;
  let resizeRaf = null;
  let lastContainerWidth = 0;
  let observer = null;
  let firstPageSettled = false;
  let resolveFirst;
  let rejectFirst;
  const firstPagePromise = new Promise((resolve, reject) => {
    resolveFirst = resolve;
    rejectFirst = reject;
  });
  // Elak amaran promise tidak ditangani jika PDF ditutup sebelum halaman pertama siap.
  firstPagePromise.catch(() => {});

  const pages = [];

  for (let number = 1; number <= pageCount; number += 1) {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    if (number === 1) {
      pageWidth = viewport.width;
      pageHeight = viewport.height;
    }
    const wrapper = document.createElement("div");
    wrapper.className = "pdf-page";
    wrapper.dataset.page = String(number);
    wrapper.style.aspectRatio = `${viewport.width} / ${viewport.height}`;

    const canvas = document.createElement("canvas");
    canvas.className = "pdf-page-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `Halaman ${number} daripada ${pageCount}`);
    wrapper.append(canvas);
    container.append(wrapper);

    pages.push({
      number,
      page,
      width: viewport.width,
      height: viewport.height,
      wrapper,
      canvas,
      rendered: false,
      rendering: false,
      renderZoom: null,
      renderTask: null,
      inView: false,
    });

    if (destroyed) {
      throw Object.assign(new Error("PDF ditutup"), { name: "AbortError" });
    }
  }

  function emit(force = false) {
    if (destroyed) return;
    const state = {
      page: currentPage,
      pageCount,
      zoomPercent: Math.round(zoomFactor * 100),
      ready,
    };
    const key = `${state.page}|${state.pageCount}|${state.zoomPercent}|${state.ready}`;
    if (!force && key === lastStateKey) return;
    lastStateKey = key;
    try {
      onState(state);
    } catch (error) {
      console.error("Ralat pemapar keadaan PDF:", error);
    }
  }

  function containerContentWidth() {
    const style = window.getComputedStyle(container);
    const paddingLeft = Number.parseFloat(style.paddingLeft) || 0;
    const paddingRight = Number.parseFloat(style.paddingRight) || 0;
    const width = container.clientWidth - paddingLeft - paddingRight;
    return Math.max(200, width || 600);
  }

  function computeFitScale() {
    fitScale = containerContentWidth() / pageWidth;
  }

  function scaledSize(page) {
    const scale = fitScale * zoomFactor;
    return {
      cssWidth: Math.max(1, Math.floor(page.width * scale)),
      cssHeight: Math.max(1, Math.floor(page.height * scale)),
    };
  }

  function updateWrapperWidths() {
    for (const item of pages) {
      const { cssWidth, cssHeight } = scaledSize(item);
      item.wrapper.style.width = `${cssWidth}px`;
      item.wrapper.style.aspectRatio = `${cssWidth} / ${cssHeight}`;
    }
  }

  function cancelPageTask(item) {
    if (item.renderTask) {
      const task = item.renderTask;
      item.renderTask = null;
      try {
        task.cancel();
      } catch {
        // Tugas mungkin sudah selesai.
      }
    }
    item.rendering = false;
    item.rendered = false;
    item.renderZoom = null;
    try {
      delete item.canvas.dataset.rendered;
    } catch {
      // abaikan
    }
  }

  function settleFirstError(error) {
    if (firstPageSettled) return;
    firstPageSettled = true;
    rejectFirst(error);
  }

  function settleFirstReady() {
    if (firstPageSettled) return;
    firstPageSettled = true;
    resolveFirst();
  }

  function renderPage(item) {
    if (destroyed) return;
    if (item.rendering && item.renderZoom === zoomFactor) return;
    if (item.rendered && item.renderZoom === zoomFactor) return;

    cancelPageTask(item);

    const { cssWidth, cssHeight } = scaledSize(item);
    const outputScale = Math.min(window.devicePixelRatio || 1, 2);
    const renderViewport = item.page.getViewport({
      scale: fitScale * zoomFactor * outputScale,
    });

    item.wrapper.style.width = `${cssWidth}px`;
    item.wrapper.style.aspectRatio = `${cssWidth} / ${cssHeight}`;

    const canvas = item.canvas;
    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;

    item.rendering = true;
    item.rendered = false;
    item.renderZoom = zoomFactor;
    delete canvas.dataset.rendered;

    let task;
    try {
      const context = canvas.getContext("2d", { alpha: false });
      task = item.page.render({
        canvasContext: context,
        viewport: renderViewport,
        background: "#ffffff",
      });
    } catch (error) {
      item.rendering = false;
      item.renderZoom = null;
      if (item.number === 1) settleFirstError(error);
      return;
    }
    item.renderTask = task;

    task.promise
      .then(() => {
        if (destroyed || item.renderTask !== task) return;
        item.renderTask = null;
        item.rendering = false;
        item.rendered = true;
        item.renderZoom = zoomFactor;
        canvas.dataset.rendered = "true";
        if (item.number === 1 && !ready) {
          ready = true;
          emit();
          settleFirstReady();
        }
      })
      .catch((error) => {
        if (destroyed || item.renderTask !== task) return;
        item.renderTask = null;
        item.rendering = false;
        item.renderZoom = null;
        if (error?.name === "RenderingCancelledException") return;
        if (item.number === 1 && !ready) {
          settleFirstError(error);
        } else {
          console.error(`Halaman ${item.number} gagal dilukis:`, error);
        }
      });
  }

  function isNearContainer(item) {
    const viewRect = container.getBoundingClientRect();
    const rect = item.wrapper.getBoundingClientRect();
    return (
      rect.bottom >= viewRect.top - NEAR_MARGIN &&
      rect.top <= viewRect.bottom + NEAR_MARGIN
    );
  }

  function renderNearby() {
    if (destroyed) return;
    for (const item of pages) {
      if (isNearContainer(item)) {
        item.inView = true;
        renderPage(item);
      } else {
        item.inView = false;
      }
    }
  }

  function setCurrentPage(number) {
    const next = clamp(number, 1, pageCount);
    if (next === currentPage) return false;
    currentPage = next;
    emit();
    return true;
  }

  function computeCurrentPageFromScroll() {
    if (destroyed) return;
    const viewRect = container.getBoundingClientRect();
    const anchor = viewRect.top + Math.min(viewRect.height * 0.35, 260);
    let bestPage = currentPage;
    let bestDistance = Infinity;
    for (const item of pages) {
      const rect = item.wrapper.getBoundingClientRect();
      if (rect.top <= anchor && rect.bottom >= anchor) {
        bestPage = item.number;
        bestDistance = 0;
        break;
      }
      const distance = Math.min(Math.abs(rect.top - anchor), Math.abs(rect.bottom - anchor));
      if (distance < bestDistance) {
        bestDistance = distance;
        bestPage = item.number;
      }
    }
    setCurrentPage(bestPage);
  }

  function scrollToPage(number, smooth = false) {
    const item = pages[clamp(number, 1, pageCount) - 1];
    if (!item) return;
    const viewRect = container.getBoundingClientRect();
    const rect = item.wrapper.getBoundingClientRect();
    const top = container.scrollTop + (rect.top - viewRect.top) - PAGE_GAP;
    try {
      container.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
    } catch {
      container.scrollTop = Math.max(0, top);
    }
  }

  function goTo(number) {
    const target = clamp(number, 1, pageCount);
    if (target === currentPage) return;
    currentPage = target;
    emit();
    scrollToPage(target);
    renderNearby();
  }

  function onScroll() {
    if (destroyed || scrollRaf !== null) return;
    scrollRaf = window.requestAnimationFrame(() => {
      scrollRaf = null;
      if (destroyed) return;
      computeCurrentPageFromScroll();
      renderNearby();
    });
  }

  function applyZoom() {
    if (destroyed) return;
    const keepPage = currentPage;
    computeFitScale();
    for (const item of pages) {
      cancelPageTask(item);
    }
    updateWrapperWidths();
    scrollToPage(keepPage);
    currentPage = keepPage;
    renderNearby();
    computeCurrentPageFromScroll();
    emit();
  }

  function zoomIn() {
    if (zoomFactor >= MAX_ZOOM) return;
    zoomFactor = clamp(zoomFactor + ZOOM_STEP, MIN_ZOOM, MAX_ZOOM);
    applyZoom();
  }

  function zoomOut() {
    if (zoomFactor <= MIN_ZOOM) return;
    zoomFactor = clamp(zoomFactor - ZOOM_STEP, MIN_ZOOM, MAX_ZOOM);
    applyZoom();
  }

  function fitWidth() {
    if (zoomFactor === 1) return;
    zoomFactor = 1;
    applyZoom();
  }

  function onResize() {
    if (destroyed || resizeRaf !== null) return;
    resizeRaf = window.requestAnimationFrame(() => {
      resizeRaf = null;
      if (destroyed) return;
      const width = containerContentWidth();
      if (Math.abs(width - lastContainerWidth) < 1) return;
      lastContainerWidth = width;
      applyZoom();
    });
  }

  function onIntersect(entries) {
    if (destroyed) return;
    for (const entry of entries) {
      const number = Number(entry.target.dataset.page);
      const item = pages[number - 1];
      if (!item) continue;
      item.inView = entry.isIntersecting;
      if (entry.isIntersecting) renderPage(item);
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (scrollRaf !== null) window.cancelAnimationFrame(scrollRaf);
    if (resizeRaf !== null) window.cancelAnimationFrame(resizeRaf);
    scrollRaf = null;
    resizeRaf = null;
    if (observer) observer.disconnect();
    observer = null;
    window.removeEventListener("resize", onResize);
    container.removeEventListener("scroll", onScroll);
    for (const item of pages) cancelPageTask(item);
    try {
      const result = pdf.destroy();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {
      // abaikan
    }
    try {
      const result = loadingTask.destroy();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {
      // abaikan
    }
    container.replaceChildren();
    settleFirstError(Object.assign(new Error("PDF ditutup"), { name: "AbortError" }));
  }

  // Susun atur awal
  lastContainerWidth = containerContentWidth();
  computeFitScale();
  updateWrapperWidths();
  container.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);

  if (typeof IntersectionObserver === "function") {
    observer = new IntersectionObserver(onIntersect, {
      root: container,
      rootMargin: `${NEAR_MARGIN}px 0px`,
      threshold: 0.01,
    });
    for (const item of pages) observer.observe(item.wrapper);
  }

  // Mulakan halaman pertama serta-merta supaya pembaca sedia tanpa menunggu pemerhati.
  renderPage(pages[0]);
  if (typeof IntersectionObserver !== "function") {
    for (const item of pages.slice(1)) renderPage(item);
  }

  await firstPagePromise;

  if (destroyed) {
    throw Object.assign(new Error("PDF ditutup"), { name: "AbortError" });
  }

  ready = true;
  emit(true);

  return {
    pageCount,
    next() {
      if (currentPage < pageCount) goTo(currentPage + 1);
    },
    prev() {
      if (currentPage > 1) goTo(currentPage - 1);
    },
    zoomIn,
    zoomOut,
    fitWidth,
    destroy,
  };
}
