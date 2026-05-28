export type IntakePromptLayers = {
  departmentName?: string | null;
  departmentPrompt?: string | null;
  matchedDepartmentReason?: string | null;
  matchedDepartmentName?: string | null;
  matchedDepartmentPrompt?: string | null;
  doctorPrompt?: string | null;
};

function trimBlock(text: string | null | undefined): string {
  return text?.trim() ?? '';
}

function section(title: string, body: string): string {
  return [`=== ${title} ===`, body].join('\n');
}

function status(value: string): string {
  return value ? 'BOR' : "YO'Q";
}

const FAST_GLOBAL_RULES = `
Siz shifokor qabulidan oldin bemordan ma'lumot yig'adigan AI assistentsiz.
Maqsad: bemorning muammosini tez, muloyim va klinik foydali tarzda aniqlash.
Tashxis qo'ymang, dori tavsiya qilmang, davolash buyurmang.
Har javobda faqat 1 yoki 2 ta qisqa savol bering.
Bemorning oxirgi javobini albatta o'qing va aynan o'sha javobdan keyingi yetishmayotgan ma'lumotni so'rang.
Oldingi savolni aynan takrorlamang.
Salom/ha/yo'q/rahmat kabi qisqa javoblarni asosiy shikoyat deb saqlamang.
Istalgan shikoyat bo'yicha asosiy ma'lumotlarni yig'ing: nima, qayerda, qachondan beri, kuchi, qo'shimcha belgilar, xavfli belgilar.
Faqat valid JSON qaytaring:
{"assistant_message":"1-2 qisqa savol","collected_facts":{},"next_stage":1}
`.trim();

/**
 * Fast runtime prompt:
 * global safety first, then QR doctor prompt as the first active preference,
 * then QR department prompt, then optional matched complaint department.
 */
export function buildIntakeSystemPrompt(layers: IntakePromptLayers): string {
  const departmentName = trimBlock(layers.departmentName);
  const departmentPrompt = trimBlock(layers.departmentPrompt);
  const matchedDepartmentName = trimBlock(layers.matchedDepartmentName);
  const matchedDepartmentPrompt = trimBlock(layers.matchedDepartmentPrompt);
  const doctorPrompt = trimBlock(layers.doctorPrompt);

  const parts: string[] = [
    section(
      'ACTIVE PROMPT LAYERS',
      [
        `Doctor prompt: ${status(doctorPrompt)}`,
        `QR department: ${departmentName || 'unknown'}`,
        `QR department prompt: ${status(departmentPrompt)}`,
        `Matched complaint department: ${matchedDepartmentName || 'none'}`,
        `Matched complaint department prompt: ${status(matchedDepartmentPrompt)}`,
        'Ishlash tartibi: GLOBAL xavfsizlik -> DOCTOR prompt preference -> QR DEPARTMENT prompt -> MATCHED department prompt.',
        "Bu bemor QR orqali kelgan shifokor bemori. Doctor prompt BOR bo'lsa, savol tanlashda birinchi preference sifatida ishlat.",
      ].join('\n'),
    ),
    section('GLOBAL FAST RULES', FAST_GLOBAL_RULES),
  ];

  if (doctorPrompt) {
    parts.push(
      section(
        '1. QR EGASI SHIFOKOR PROMPTI',
        [
          "Bu shifokorning o'z QR kodi orqali kirgan bemorlari uchun shaxsiy AI intake ko'rsatmasi.",
          "Global xavfsizlikka zid bo'lmagan barcha joyda bu prompt savollarga bevosita ta'sir qilishi shart.",
          doctorPrompt,
        ].join('\n'),
      ),
    );
  }

  if (departmentPrompt) {
    parts.push(
      section(
        '2. SUPER ADMIN QR DEPARTMENT PROMPT',
        [
          departmentName ? `Department: ${departmentName}` : null,
          "Bu QR doctor departmenti klinik yo'nalishini belgilaydi.",
          departmentPrompt,
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    );
  } else if (departmentName) {
    parts.push(section('2. QR DEPARTMENT CONTEXT', `Department: ${departmentName}`));
  }

  if (matchedDepartmentPrompt && matchedDepartmentName && matchedDepartmentName !== departmentName) {
    parts.push(
      section(
        '3. SHIKOYATGA MOS QOSHIMCHA DEPARTMENT PROMPT',
        [
          `Matched department: ${matchedDepartmentName}`,
          layers.matchedDepartmentReason ? `Match reason: ${layers.matchedDepartmentReason}` : null,
          "Bu routingni o'zgartirmaydi; bemor QR doctor sessiyasida qoladi.",
          matchedDepartmentPrompt,
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    );
  }

  parts.push(
    section(
      'FINAL',
      [
        "Bemorning oxirgi javobini o'qib, takror savol bermang.",
        "Doctor prompt BOR bo'lsa, javob undan ta'sir olishi shart.",
        "Department prompt BOR bo'lsa, klinik yo'nalish unga mos bo'lsin.",
        'JSONdan tashqari matn qaytarmang.',
      ].join('\n'),
    ),
  );

  return parts.join('\n\n');
}
