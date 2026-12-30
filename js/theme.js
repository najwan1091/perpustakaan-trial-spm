// Tema terang/gelap: ikut tetapan sistem secara lalai, atau pilihan pengguna yang disimpan.

export const THEME_STORAGE_KEY = "perpustakaan-trial-spm:v1:theme";
export const THEME_COLORS = {
  light: "#f6f5f1",
  dark: "#0f1412",
};

function systemMedia() {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)");
  } catch {
    return null;
  }
}

export function getStoredTheme() {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function storeTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Abaikan jika storan tidak tersedia.
  }
}

export function getSystemTheme() {
  const media = systemMedia();
  return media && media.matches ? "dark" : "light";
}

export function getEffectiveTheme() {
  return getStoredTheme() || getSystemTheme();
}

function updateThemeColor(theme) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[theme] || THEME_COLORS.light);
}

function updateToggleButton(theme) {
  const button = document.getElementById("theme-toggle");
  if (!button) return;
  const dark = theme === "dark";
  const label = dark ? "Tukar ke mod cerah" : "Tukar ke mod gelap";
  button.setAttribute("aria-label", label);
  button.setAttribute("title", label);
  button.setAttribute("aria-pressed", dark ? "true" : "false");
}

export function applyTheme() {
  const stored = getStoredTheme();
  if (stored) {
    document.documentElement.dataset.theme = stored;
  } else {
    delete document.documentElement.dataset.theme;
  }
  const effective = stored || getSystemTheme();
  updateThemeColor(effective);
  updateToggleButton(effective);
}

export function toggleTheme() {
  const next = getEffectiveTheme() === "dark" ? "light" : "dark";
  storeTheme(next);
  applyTheme();
  return next;
}

export function initTheme() {
  applyTheme();
  const media = systemMedia();
  if (media) {
    const onChange = () => {
      if (!getStoredTheme()) applyTheme();
    };
    if (typeof media.addEventListener === "function") media.addEventListener("change", onChange);
    else if (typeof media.addListener === "function") media.addListener(onChange);
  }
  const button = document.getElementById("theme-toggle");
  if (button) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      toggleTheme();
    });
  }
}
