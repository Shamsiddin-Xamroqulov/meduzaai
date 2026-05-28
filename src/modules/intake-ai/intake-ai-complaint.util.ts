type ChatLine = { role: string; text: string };

const GREETING_ONLY =
  /^(salom|assalomu?\s*alaykum|hello|hi|hayr|rahmat|ok|oke|xa|ha|yo['']?q|bilmayman|yaxshi)$/i;

function isGreetingOnly(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (GREETING_ONLY.test(t)) return true;
  if (t.length < 12 && !/\d/.test(t) && !/(og'riq|og‘riq|kasal|nafas|qon|isitma|shikoyat)/i.test(t)) {
    return GREETING_ONLY.test(t);
  }
  return false;
}

const COLLECTED_COMPLAINT_KEYS = [
  'chief_complaint',
  'complaint',
  'main_complaint',
  'asosiy_shikoyat',
  'problem',
  'symptom',
  'patient_complaint_line',
];

export function looksLikeAiIntakePrompt(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  const questions = (t.match(/\?/g) || []).length;
  if (questions >= 2) return true;
  if (
    questions >= 1 &&
    /(assalomu|iltimos|yuragingiz|og'riq|og‘riq|qayerda|1 dan 10|qaysi|tanlang|javobingiz)/i.test(t)
  ) {
    return true;
  }
  return false;
}

function readCollectedComplaint(collected: Record<string, unknown>): string | null {
  for (const key of COLLECTED_COMPLAINT_KEYS) {
    const v = collected[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const o = v as Record<string, unknown>;
      if (typeof o.text === 'string' && o.text.trim()) return o.text.trim();
      if (typeof o.matn === 'string' && o.matn.trim()) return o.matn.trim();
    }
  }
  return null;
}

/** Bemorning AI chatdagi shikoyati — savolnoma/assistent matni emas. */
export function extractPatientComplaintLine(
  messages: ChatLine[],
  collected?: Record<string, unknown>,
): string {
  const fromCollected = collected ? readCollectedComplaint(collected) : null;
  if (fromCollected && !looksLikeAiIntakePrompt(fromCollected)) {
    return fromCollected;
  }

  const patientLines = messages
    .filter((m) => m.role === 'patient' && m.text?.trim())
    .map((m) => m.text.trim())
    .filter((line) => !isGreetingOnly(line));

  if (!patientLines.length) return '';

  const first = patientLines[0];
  if (!looksLikeAiIntakePrompt(first)) return first;

  const meaningful = patientLines.filter((line) => line.length > 3 && !isGreetingOnly(line));
  const joined = meaningful.slice(0, 2).join('. ');
  return joined || first;
}

export function collectSymptomLabels(collected: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === 'string' && v.trim() && !looksLikeAiIntakePrompt(v)) {
      out.push(v.trim());
    }
    if (Array.isArray(v)) {
      v.forEach(push);
    }
  };
  push(collected.symptoms);
  push(collected.positive_symptoms);
  push(collected.bor_simptomlar);
  return [...new Set(out)];
}
