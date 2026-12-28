// Pengekstrakan metadata carian daripada nama folder dan fail sebenar manifest.
// Nilai pilihan penapis dijana daripada dokumen yang wujud, bukan senarai statik.

const MARKS = /\p{M}/gu;

export function normalizeKey(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(MARKS, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function buildAliasMap(definitions) {
  const map = new Map();
  const aliases = [];
  for (const [label, names] of definitions) {
    for (const name of names) {
      const key = normalizeKey(name);
      if (!key) continue;
      if (!map.has(key)) map.set(key, label);
      aliases.push([key, label]);
    }
  }
  aliases.sort((a, b) => b[0].length - a[0].length);
  return { map, aliases };
}

const SUBJECTS = buildAliasMap([
  ["Bahasa Melayu", ["bahasa melayu", "b melayu", "bm"]],
  ["Bahasa Inggeris", ["bahasa inggeris", "b inggeris", "english", "bi"]],
  ["Bahasa Arab", ["bahasa arab", "b arab", "ba"]],
  ["Bahasa Cina", ["bahasa cina", "b cina", "bc"]],
  ["Matematik Tambahan", ["matematik tambahan", "addmath", "add math", "add maths"]],
  ["Matematik", ["matematik", "math", "mathematics"]],
  ["Sains Komputer", ["sains komputer", "skomputer", "sains computer"]],
  ["Sains Sukan", ["sains sukan"]],
  ["Sains Rumah Tangga", ["sains rumah tangga"]],
  ["Sains Tambahan", ["sains tambahan"]],
  ["Sains", ["sains", "science"]],
  ["Biologi", ["biologi", "biology"]],
  ["Fizik", ["fizik", "physics"]],
  ["Kimia", ["kimia", "chemistry"]],
  ["Sejarah", ["sejarah", "history"]],
  ["Geografi", ["geografi", "geography"]],
  ["Ekonomi", ["ekonomi", "ekonomi asas", "eknomi"]],
  ["Perniagaan", ["perniagaan"]],
  ["Prinsip Perakaunan", ["prinsip perakaunan", "prinsip akaun"]],
  ["Pendidikan Islam", ["pendidikan islam", "pend islam", "pai"]],
  ["Pendidikan Moral", ["pendidikan moral", "pend moral", "moral"]],
  ["PQS", ["pqs"]],
  ["PSI", ["psi"]],
  ["Tasawwur Islam", ["tasawwur islam", "tawassur islam", "tasawwur"]],
  ["Usul Al-Din", ["usul al din", "usul aldin", "usul al-din"]],
  ["Al-Syariah", ["al syariah", "al-syariah", "syariah"]],
  ["Manahij", ["manahij"]],
  ["LAM", ["lam"]],
  ["Al-Adab Wa Al-Balaghah", ["al adab wa al balaghah"]],
  ["Reka Cipta", ["reka cipta"]],
  ["Pertanian", ["pertanian"]],
  ["Kesusasteraan Melayu Komunikatif", ["kesusasteraan melayu komunikatif", "kesusteraan melayu komunikatif", "kmk"]],
  ["Kesusasteraan Tamil", ["kesusasteraan tamil"]],
  ["SRT", ["srt"]],
  ["GKT", ["gkt"]],
]);

const STATES = buildAliasMap([
  ["Kuala Lumpur & Putrajaya", ["wilayah kl putrajaya", "wilayah kl dan putrajaya"]],
  ["Negeri Sembilan", ["negeri sembilan", "n sembilan", "nsembilan", "n9"]],
  ["Pulau Pinang", ["pulau pinang", "p pinang"]],
  ["Kuala Lumpur", ["kuala lumpur", "wpkl"]],
  ["Johor", ["johor"]],
  ["Kedah", ["kedah"]],
  ["Kelantan", ["kelantan"]],
  ["Melaka", ["melaka", "malacca"]],
  ["Pahang", ["pahang"]],
  ["Perak", ["perak"]],
  ["Perlis", ["perlis"]],
  ["Sabah", ["sabah"]],
  ["Sarawak", ["sarawak"]],
  ["Selangor", ["selangor"]],
  ["Terengganu", ["terengganu"]],
  ["Putrajaya", ["putrajaya"]],
  ["Labuan", ["labuan"]],
  ["SBP", ["sbp"]],
  ["MRSM", ["mrsm"]],
  ["SMKA/SABK", ["smka sabk", "smka", "sabk"]],
]);

function cleanComponent(value) {
  return normalizeKey(value)
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/\b(?:f|t|form|tingkatan)\s*[45]\b/g, " ")
    .replace(/\bby topic\b/g, " ")
    .replace(/\bsemua negeri\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAlias(text, aliases) {
  const padded = ` ${text} `;
  for (const [alias, label] of aliases) {
    if (padded.includes(` ${alias} `)) return label;
  }
  return "";
}

function detectFromPath(pathNames, aliases) {
  for (const raw of pathNames) {
    const cleaned = cleanComponent(raw);
    if (!cleaned) continue;
    if (aliases.map.has(cleaned)) return aliases.map.get(cleaned);
  }
  return "";
}

function detectAlias(pathNames, name, aliases) {
  const fromPath = detectFromPath(pathNames, aliases);
  if (fromPath) return fromPath;
  for (const raw of pathNames) {
    const match = hasAlias(cleanComponent(raw), aliases.aliases);
    if (match) return match;
  }
  return hasAlias(normalizeKey(name), aliases.aliases);
}

function detectYear(pathNames, name) {
  const yearFrom = (value) => {
    const matches = String(value ?? "").match(/\b(?:19|20)\d{2}\b/g) || [];
    // Tahun peperiksaan/nota moden; abaikan tahun sejarah seperti 1948 atau 1957 dalam teks.
    return matches.find((year) => Number(year) >= 2000 && Number(year) <= 2099) || "";
  };
  for (const raw of pathNames) {
    const year = yearFrom(raw);
    if (year) return year;
  }
  return yearFrom(name);
}

function containsAny(text, phrases) {
  const padded = ` ${text} `;
  return phrases.some((phrase) => padded.includes(` ${phrase} `));
}

function detectMaterial(allText) {
  if (containsAny(allText, ["skema", "jawapan", "answer", "answers"])) return "Skema Jawapan";
  if (containsAny(allText, ["modul"])) return "Modul";
  if (containsAny(allText, ["nota"])) return "Nota";
  if (containsAny(allText, ["latihan"])) return "Latihan";
  if (containsAny(allText, ["amali", "uas", "eksperimen"])) return "Amali";
  if (containsAny(allText, ["soalan", "trial", "percubaan", "kertas", "spm", "peperiksaan", "ujian"])) return "Soalan";
  return "Lain-lain";
}

function detectCategory(pathText, allText) {
  if (containsAny(allText, ["model"])) return "Kertas Model";
  if (
    containsAny(allText, [
      "topikal",
      "topical",
      "by topic",
      "ikut topik",
      "mengikut topik",
      "ikut bab",
      "mengikut bab",
    ])
  ) {
    return "Topikal";
  }
  if (pathText.includes(" amali sains ") || containsAny(allText, ["amali", "uas"])) return "Amali Sains";
  if (containsAny(allText, ["soalan spm", "spm u", "sebenar"])) return "SPM Sebenar";
  if (pathText.includes(" trial spm ") || containsAny(allText, ["trial", "percubaan"])) return "Trial SPM";
  if (pathText.includes(" nota ") || pathText.includes(" latihan ")) return "Nota & Latihan";
  return "Lain-lain";
}

/**
 * @param {{pathNames?: string[], name?: string}} input
 * @returns {{subject: string, state: string, year: string, material: string, category: string}}
 */
export function deriveMetadata({ pathNames = [], name = "" } = {}) {
  const cleanPath = pathNames.map((part) => String(part ?? "")).filter(Boolean);
  const cleanName = String(name ?? "");
  const pathText = ` ${normalizeKey(cleanPath.join(" "))} `;
  const allText = ` ${normalizeKey([...cleanPath, cleanName].join(" "))} `;
  return {
    subject: detectAlias(cleanPath, cleanName, SUBJECTS),
    state: detectAlias(cleanPath, cleanName, STATES),
    year: detectYear(cleanPath, cleanName),
    material: detectMaterial(allText),
    category: detectCategory(pathText, allText),
  };
}

export function collectFacets(docs) {
  const fields = ["subject", "state", "year", "material", "category"];
  const sets = Object.fromEntries(fields.map((field) => [field, new Set()]));
  for (const doc of docs) {
    for (const field of fields) {
      const value = doc[field];
      if (value) sets[field].add(value);
    }
  }
  return Object.fromEntries(
    fields.map((field) => [
      field,
      Array.from(sets[field]).sort((a, b) => {
        if (field === "year") return Number(b) - Number(a);
        return a.localeCompare(b, "ms", { numeric: true, sensitivity: "base" });
      }),
    ]),
  );
}
