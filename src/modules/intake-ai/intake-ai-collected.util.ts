import {
  collectSymptomLabels,
  extractPatientComplaintLine,
  looksLikeAiIntakePrompt,
} from './intake-ai-complaint.util';

type ChatLine = { role: string; text: string };

const GREETING_ONLY =
  /^(salom|assalomu?\s*alaykum|hello|hi|hayr|rahmat|ok|oke|xa|ha|yo['']?q|bilmayman|yaxshi|rahmat)$/i;

const BODY_AREA_ALIASES: Record<string, string> = {
  bosh: 'head',
  head: 'head',
  yurak: 'chest',
  heart: 'chest',
  cardiac: 'chest',
  kardio: 'chest',
  "ko'krak": 'chest',
  kokrak: 'chest',
  chest: 'chest',
  qorin: 'abdomen',
  abdomen: 'abdomen',
  bel: 'back',
  back: 'back',
  oyoq: 'limbs',
  "qo'l": 'limbs',
  limbs: 'limbs',
  tomoq: 'throat',
  throat: 'throat',
  teri: 'skin',
  skin: 'skin',
  umumiy: 'general',
  general: 'general',
};

const BODY_AREA_LABELS: Record<string, string> = {
  head: 'Bosh',
  chest: "Ko'krak/yurak sohasi",
  abdomen: 'Qorin',
  back: 'Bel/orqa',
  limbs: "Qo'l/oyoq",
  throat: 'Tomoq',
  skin: 'Teri',
  general: 'Umumiy',
};

const BODY_AREA_KEYWORDS: Array<{ key: string; pattern: RegExp }> = [
  { key: 'chest', pattern: /heart|cardiac|kardio|yurak|ko'?krak|kokrak|chest|nafas|hansirash/i },
  { key: 'abdomen', pattern: /qorin|abdomen|oshqozon|ichak/i },
  { key: 'back', pattern: /\bbel\b|orqa|back/i },
  { key: 'limbs', pattern: /oyoq|qo'?l|limb|tizza|yelka|bilak/i },
  { key: 'head', pattern: /bosh|head|migren/i },
  { key: 'throat', pattern: /tomoq|burun|quloq|lor|ent|throat/i },
  { key: 'skin', pattern: /teri|skin|toshma|qichish/i },
];

const REQUIRED_FOR_QUALITY: { key: string; label: string }[] = [
  { key: 'chief_complaint', label: 'Asosiy shikoyat' },
  { key: 'duration', label: 'Davomiyligi' },
  { key: 'location', label: 'Lokalizatsiya' },
  { key: 'pain_score', label: 'Og\'riq shiddati' },
];

const MISSING_FIELD_QUESTIONS: Record<string, string> = {
  chief_complaint: 'Asosiy shikoyatni bemor o\'z so\'zida qayta so\'rang',
  duration: 'Belgilar qachondan boshlanganini aniqlang',
  location: 'Aniq lokalizatsiyani so\'rang',
  pain_score: 'Og\'riq shiddatini 1–10 shkalada so\'rang',
  symptoms: "Qo'shimcha belgilarni ro'yxatlang",
  body_area: 'Anatomik sohani aniqlang',
};

const MISSING_FIELD_LABELS: Record<string, string> = {
  chief_complaint: 'Asosiy shikoyat',
  duration: 'Davomiyligi',
  location: 'Lokalizatsiya',
  pain_score: "Og'riq shiddati",
  symptoms: "Qo'shimcha belgilar",
  body_area: 'Tana sohasi',
  medications: 'Dorilar',
  allergies: 'Allergiya',
  chronic_conditions: 'Surunkali kasalliklar',
  previous_history: 'Oldingi kasalliklar',
  trauma: 'Jarohat/yot jism',
};

function isGreetingOnly(text: string): boolean {
  const t = text.trim();
  if (!t || t.length < 4) return GREETING_ONLY.test(t);
  if (GREETING_ONLY.test(t)) return true;
  if (t.length < 12 && !/\d/.test(t) && !/(og'riq|og‘riq|kasal|nafas|qon|isitma|shikoyat)/i.test(t)) {
    return GREETING_ONLY.test(t);
  }
  return false;
}

function asTrimmedString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s || null;
}

function normalizeBodyArea(v: unknown): string | null {
  const s = asTrimmedString(v);
  if (!s) return null;
  const tokens = s
    .split(/[|,;/]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const candidates = tokens.length ? tokens : [s.toLowerCase()];
  for (const token of candidates) {
    const direct = BODY_AREA_ALIASES[token];
    if (direct) return direct;
    for (const { key, pattern } of BODY_AREA_KEYWORDS) {
      if (pattern.test(token)) return key;
    }
  }
  return BODY_AREA_ALIASES[s.toLowerCase()] ?? null;
}

function displayBodyArea(v: unknown): string {
  const area = normalizeBodyArea(v);
  if (!area) return displayValue(v);
  return BODY_AREA_LABELS[area] ?? area;
}

function normalizePainScore(v: unknown): number | null {
  if (typeof v === 'number' && !Number.isNaN(v)) {
    return Math.min(10, Math.max(1, Math.round(v)));
  }
  const s = asTrimmedString(v);
  if (!s) return null;
  const m = s.match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  if (n >= 1 && n <= 10) return n;
  return null;
}

function normalizeYesNoUnknown(v: unknown): string | null {
  const s = asTrimmedString(v)?.toLowerCase();
  if (!s) return null;
  if (['yes', 'ha', 'bor', 'true'].includes(s)) return 'yes';
  if (['no', "yo'q", 'yoq', 'false'].includes(s)) return 'no';
  if (s === 'unknown') return 'unknown';
  return s;
}

function normalizeStringArray(v: unknown): string[] | null {
  if (!Array.isArray(v)) {
    const single = asTrimmedString(v);
    return single && !looksLikeAiIntakePrompt(single) ? [single] : null;
  }
  const items = v
    .map((x) => (typeof x === 'string' ? x.trim() : typeof x === 'object' && x && 'symptom' in x ? String((x as { symptom: string }).symptom).trim() : ''))
    .filter((x) => x && !looksLikeAiIntakePrompt(x) && !isGreetingOnly(x));
  return items.length ? [...new Set(items)] : null;
}

function normalizeRiskLevel(v: unknown): 'low' | 'medium' | 'high' | 'urgent' | null {
  const s = asTrimmedString(v)?.toLowerCase();
  if (s === 'low' || s === 'medium' || s === 'high' || s === 'urgent') return s;
  return null;
}

/** Sanitize a single batch of facts from the model before merge. */
export function sanitizeNewCollectedFacts(facts: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  const complaint = asTrimmedString(facts.chief_complaint) ?? asTrimmedString(facts.complaint);
  if (complaint && !isGreetingOnly(complaint) && !looksLikeAiIntakePrompt(complaint)) {
    out.chief_complaint = complaint;
  }

  const bodyArea = normalizeBodyArea(facts.body_area ?? facts.soha);
  if (bodyArea) out.body_area = bodyArea;

  for (const key of ['duration', 'onset', 'location', 'progression'] as const) {
    const v = asTrimmedString(facts[key]);
    if (v && v !== 'unknown') out[key] = v;
  }

  const side = asTrimmedString(facts.side ?? facts.tomon);
  if (side && side !== 'unknown') out.side = side;

  const pain = normalizePainScore(facts.pain_score ?? facts.severity);
  if (pain != null) out.pain_score = pain;

  const loc = asTrimmedString(facts.localization);
  if (loc && !out.location) out.location = loc;

  const symptoms = normalizeStringArray(facts.symptoms ?? facts.positive_symptoms ?? facts.bor_simptomlar);
  if (symptoms) out.symptoms = symptoms;

  const redFlags = normalizeStringArray(facts.red_flags ?? facts.xavfli_belgilar);
  if (redFlags) out.red_flags = redFlags;

  for (const key of ['medications', 'allergies', 'chronic_conditions', 'previous_history', 'trauma'] as const) {
    const v = normalizeYesNoUnknown(facts[key]);
    if (v) out[key] = v;
  }

  const doctorSummary = asTrimmedString(facts.doctor_summary);
  if (doctorSummary && !looksLikeAiIntakePrompt(doctorSummary) && doctorSummary.length >= 20) {
    out.doctor_summary = doctorSummary;
  }

  const missing = normalizeStringArray(facts.missing_fields);
  if (missing) out.missing_fields = missing;

  const recommended = normalizeStringArray(facts.recommended_questions ?? facts.tavsiya_etiladigan_savollar);
  if (recommended) out.recommended_questions = recommended;

  const risk = normalizeRiskLevel(facts.risk_level);
  if (risk) out.risk_level = risk;

  const riskReason = asTrimmedString(facts.risk_reason);
  if (riskReason) out.risk_reason = riskReason;

  return out;
}

/** Merge previous + new facts; arrays union; skip invalid overwrites. */
export function mergeCollectedFacts(
  prev: Record<string, unknown>,
  incoming: Record<string, unknown>,
): Record<string, unknown> {
  const clean = sanitizeNewCollectedFacts(incoming);
  const merged = { ...prev };

  for (const [key, value] of Object.entries(clean)) {
    if (key === 'symptoms' || key === 'red_flags') {
      const prevArr = normalizeStringArray(merged[key]) ?? [];
      const newArr = normalizeStringArray(value) ?? [];
      const combined = [...new Set([...prevArr, ...newArr])];
      if (combined.length) merged[key] = combined;
      continue;
    }
    if (key === 'recommended_questions' || key === 'missing_fields') {
      const prevArr = normalizeStringArray(merged[key]) ?? [];
      const newArr = normalizeStringArray(value) ?? [];
      merged[key] = [...new Set([...prevArr, ...newArr])];
      continue;
    }
    merged[key] = value;
  }

  return merged;
}

function hasMeaningfulValue(collected: Record<string, unknown>, key: string): boolean {
  const v = collected[key];
  if (v == null || v === '' || v === 'unknown') return false;
  if (key === 'chief_complaint' && typeof v === 'string' && isGreetingOnly(v)) return false;
  if (key === 'pain_score') return normalizePainScore(v) != null;
  if (key === 'symptoms') return (normalizeStringArray(v)?.length ?? 0) > 0;
  if (key === 'body_area') return normalizeBodyArea(v) != null;
  return true;
}

function normalizeMissingFieldKey(input: string): string | null {
  const key = input
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');

  const aliases: Record<string, string> = {
    complaint: 'chief_complaint',
    asosiy_shikoyat: 'chief_complaint',
    chief_complaint: 'chief_complaint',
    davomiyligi: 'duration',
    duration: 'duration',
    vaqt: 'duration',
    lokalizatsiya: 'location',
    localization: 'location',
    location: 'location',
    pain: 'pain_score',
    severity: 'pain_score',
    pain_score: 'pain_score',
    og_riq: 'pain_score',
    ogriq: 'pain_score',
    symptoms: 'symptoms',
    symptomlar: 'symptoms',
    bor_simptomlar: 'symptoms',
    body_area: 'body_area',
    soha: 'body_area',
    tana_sohasi: 'body_area',
    red_flags: 'red_flags',
    xavfli_belgilar: 'red_flags',
    allergies: 'allergies',
    allergiya: 'allergies',
    medications: 'medications',
    dorilar: 'medications',
    chronic_conditions: 'chronic_conditions',
    surunkali_kasalliklar: 'chronic_conditions',
    previous_history: 'previous_history',
    oldingi_tarix: 'previous_history',
    trauma: 'trauma',
  };
  return aliases[key] ?? null;
}

function isFieldStillMissing(collected: Record<string, unknown>, key: string): boolean {
  if (key === 'red_flags') return false;
  if (key === 'body_area') {
    return !hasMeaningfulValue(collected, 'body_area') && !hasMeaningfulValue(collected, 'location');
  }
  if (key === 'location') {
    return !hasMeaningfulValue(collected, 'location') && !hasMeaningfulValue(collected, 'body_area');
  }
  return !hasMeaningfulValue(collected, key);
}

export function computeMissingFieldLabels(collected: Record<string, unknown>): string[] {
  const missingKeys: string[] = [];
  for (const { key } of REQUIRED_FOR_QUALITY) {
    if (!hasMeaningfulValue(collected, key)) missingKeys.push(key);
  }
  if (!hasMeaningfulValue(collected, 'symptoms') && !hasMeaningfulValue(collected, 'body_area')) {
    missingKeys.push('symptoms');
  }

  const aiMissing = normalizeStringArray(collected.missing_fields) ?? [];
  const labels = new Set<string>();
  for (const key of missingKeys) {
    const label = MISSING_FIELD_LABELS[key] ?? key;
    labels.add(label);
  }
  for (const m of aiMissing) {
    const key = normalizeMissingFieldKey(m);
    if (!key || !isFieldStillMissing(collected, key)) continue;
    labels.add(MISSING_FIELD_LABELS[key] ?? m);
  }
  return [...labels];
}

export function computeRecommendedQuestions(collected: Record<string, unknown>): string[] {
  const fromAi = normalizeStringArray(collected.recommended_questions) ?? [];
  const questions: string[] = fromAi.filter((q) => !looksLikeAiIntakePrompt(q));
  for (const { key } of REQUIRED_FOR_QUALITY) {
    if (!hasMeaningfulValue(collected, key) && MISSING_FIELD_QUESTIONS[key]) {
      questions.push(MISSING_FIELD_QUESTIONS[key]);
    }
  }
  if (!hasMeaningfulValue(collected, 'symptoms') && MISSING_FIELD_QUESTIONS.symptoms) {
    questions.push(MISSING_FIELD_QUESTIONS.symptoms);
  }
  return [...new Set(questions)].slice(0, 6);
}

export function buildOneLineClinicalSummary(
  collected: Record<string, unknown>,
  complaintLine: string,
): string {
  if (complaintLine && !isGreetingOnly(complaintLine)) return complaintLine;

  const parts: string[] = [];
  const cc = asTrimmedString(collected.chief_complaint);
  if (cc && !isGreetingOnly(cc)) parts.push(cc);
  const dur = asTrimmedString(collected.duration);
  if (dur) parts.push(dur);
  const loc = asTrimmedString(collected.location);
  const pain = normalizePainScore(collected.pain_score);
  if (loc) parts.push(loc);
  if (pain != null) parts.push(`og'riq ${pain}/10`);
  const symptoms = collectSymptomLabels(collected);
  if (symptoms.length) parts.push(symptoms.slice(0, 3).join(', '));

  return parts.join(' · ') || '';
}

export function buildDoctorSummaryText(
  collected: Record<string, unknown>,
  complaintLine: string,
): string {
  const fromAi = asTrimmedString(collected.doctor_summary);
  if (fromAi && !looksLikeAiIntakePrompt(fromAi)) return fromAi;

  const parts: string[] = [];
  const line = buildOneLineClinicalSummary(collected, complaintLine);
  if (line) parts.push(`Asosiy: ${line}.`);

  const dur = asTrimmedString(collected.duration);
  const onset = asTrimmedString(collected.onset);
  if (dur || onset) {
    parts.push(`Vaqt: ${[dur, onset].filter(Boolean).join(', ')}.`);
  }

  const pain = normalizePainScore(collected.pain_score);
  const loc = asTrimmedString(collected.location);
  const side = asTrimmedString(collected.side);
  if (pain != null || loc) {
    parts.push(
      `Og'riq/lokal: ${[loc, side, pain != null ? `${pain}/10` : null].filter(Boolean).join(', ')}.`,
    );
  }

  const symptoms = collectSymptomLabels(collected);
  if (symptoms.length) parts.push(`Belgilar: ${symptoms.join(', ')}.`);

  const redFlags = normalizeStringArray(collected.red_flags) ?? [];
  if (redFlags.length) parts.push(`Xavfli: ${redFlags.join(', ')}.`);

  const risk = normalizeRiskLevel(collected.risk_level);
  const riskReason = asTrimmedString(collected.risk_reason);
  if (risk) parts.push(`Xavf daraja: ${risk}${riskReason ? ` (${riskReason})` : ''}.`);

  return parts.join(' ').trim() || '—';
}

export function computeDataQuality(
  collected: Record<string, unknown>,
  stage: number,
): { score: number; level: 'low' | 'medium' | 'high' } {
  let filled = 0;
  const keys = ['chief_complaint', 'duration', 'location', 'pain_score', 'body_area', 'symptoms'];
  for (const key of keys) {
    if (hasMeaningfulValue(collected, key)) filled += 1;
  }
  const base = Math.round((filled / keys.length) * 70);
  const stageBonus = stage >= 7 ? 25 : stage >= 5 ? 15 : stage >= 3 ? 8 : 0;
  const score = Math.min(100, base + stageBonus);
  const level = score >= 70 ? 'high' : score >= 45 ? 'medium' : 'low';
  return { score, level };
}

function displayValue(v: unknown): string {
  if (v == null || v === '' || v === 'unknown') return 'unknown';
  if (typeof v === 'number') return String(v);
  return String(v);
}

function hasChestOrBreathingConcern(collected: Record<string, unknown>, complaintLine: string): boolean {
  const blob = [
    complaintLine,
    collected.chief_complaint,
    collected.location,
    collected.body_area,
    ...(normalizeStringArray(collected.symptoms) ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return /yurak|ko'?krak|kokrak|chest|nafas|hansirash|qisil/i.test(blob);
}

function inferRisk(
  collected: Record<string, unknown>,
  complaintLine: string,
  dbRiskLevel?: string | null,
): { level: 'low' | 'medium' | 'high' | 'urgent'; reason: string } {
  const redFlags = normalizeStringArray(collected.red_flags) ?? [];
  const pain = normalizePainScore(collected.pain_score ?? collected.severity);
  const modelRisk = normalizeRiskLevel(collected.risk_level);
  const dbRisk = normalizeRiskLevel(dbRiskLevel ?? undefined);
  const chestConcern = hasChestOrBreathingConcern(collected, complaintLine);

  if (redFlags.length > 0) {
    return { level: 'urgent', reason: `Xavfli belgilar: ${redFlags.slice(0, 3).join(', ')}` };
  }
  if (chestConcern && pain != null && pain >= 7) {
    return { level: 'high', reason: `Yurak/nafas sohasi shikoyati va og'riq ${pain}/10` };
  }
  if (chestConcern) {
    return { level: 'medium', reason: 'Yurak yoki nafas sohasi shikoyati bor' };
  }
  if (pain != null && pain >= 8) {
    return { level: 'high', reason: `Og'riq shiddati ${pain}/10` };
  }
  if (pain != null && pain >= 5) {
    return { level: 'medium', reason: `Og'riq shiddati ${pain}/10` };
  }

  const level = modelRisk ?? dbRisk ?? 'low';
  const reason = asTrimmedString(collected.risk_reason) ?? 'Xavfli belgi qayd etilmagan';
  return { level, reason };
}

export type DoctorDashboardPayload = {
  bir_qatorlik_xulosa: string;
  eslatma: string;
  asosiy_shikoyat: { matn: string; soha: string; questionnaire: string };
  vaqt_jadvali: { davomiyligi: unknown; boshlangani: string; dinamika: string };
  ogirlik_lokalizatsiya: {
    ogirlik_bali: unknown;
    manba: string;
    tomon: string;
    tafsilot: unknown;
  };
  bor_simptomlar: string[];
  xavfli_belgilar: string[];
  dorilar: { qabul_qilgan: string };
  allergiya: { bormi: string };
  surunkali_kasalliklar: { bormi: string };
  oldingi_tarix: { avval_bolgan: string };
  jarohat_yot_jism: { mavjud: string };
  yetishmayotgan_malumotlar: string[];
  tavsiya_etiladigan_savollar: string[];
  shifokor_uchun_ai_xulosa: string;
  malumot_sifati: { score: number; level: 'low' | 'medium' | 'high' };
  xavf: { level: string; sababi: string };
};

export function buildDoctorDashboardPayload(input: {
  collected: Record<string, unknown>;
  stage: number;
  chatLines: ChatLine[];
  dbRiskLevel?: string | null;
}): DoctorDashboardPayload {
  const { collected, stage, chatLines, dbRiskLevel } = input;
  const complaintLine = extractPatientComplaintLine(chatLines, collected);
  const oneLine = buildOneLineClinicalSummary(collected, complaintLine) || '—';
  const symptoms = collectSymptomLabels(collected);
  const redFlags = normalizeStringArray(collected.red_flags) ?? [];
  const missing = computeMissingFieldLabels(collected);
  const recommended = computeRecommendedQuestions(collected);
  const doctorSummary = buildDoctorSummaryText(collected, complaintLine);
  const { score, level } = computeDataQuality(collected, stage);

  const risk = inferRisk(collected, complaintLine, dbRiskLevel);

  const pain = normalizePainScore(collected.pain_score ?? collected.severity);

  return {
    bir_qatorlik_xulosa: oneLine,
    eslatma:
      missing.length > 0
        ? `AI intake: ${missing.length} ta maydon hali to'liq emas. Shifokor tekshiruvi tavsiya etiladi.`
        : '',
    asosiy_shikoyat: {
      matn: oneLine !== '—' ? oneLine : displayValue(collected.chief_complaint),
      soha: displayBodyArea(collected.body_area ?? collected.soha ?? collected.location),
      questionnaire: 'ai_intake',
    },
    vaqt_jadvali: {
      davomiyligi: collected.duration ?? 'unknown',
      boshlangani: displayValue(collected.onset),
      dinamika: displayValue(collected.progression),
    },
    ogirlik_lokalizatsiya: {
      ogirlik_bali: pain ?? 'unknown',
      manba: 'patient_report',
      tomon: displayValue(collected.side ?? collected.tomon),
      tafsilot: collected.location ?? collected.localization ?? 'unknown',
    },
    bor_simptomlar: symptoms,
    xavfli_belgilar: redFlags,
    dorilar: { qabul_qilgan: displayValue(collected.medications) },
    allergiya: { bormi: displayValue(collected.allergies) },
    surunkali_kasalliklar: { bormi: displayValue(collected.chronic_conditions) },
    oldingi_tarix: { avval_bolgan: displayValue(collected.previous_history) },
    jarohat_yot_jism: { mavjud: displayValue(collected.trauma) },
    yetishmayotgan_malumotlar: missing,
    tavsiya_etiladigan_savollar: recommended,
    shifokor_uchun_ai_xulosa: doctorSummary,
    malumot_sifati: { score, level },
    xavf: { level: risk.level, sababi: risk.reason },
  };
}
