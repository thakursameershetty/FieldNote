/**
 * Languages a technician can turn on. Each Indian language comes in two forms:
 * its own script ("Native") and the mixed, English-letters way technicians
 * actually type and talk (Tenglish, Hinglish, …). Turning a language on adds
 * both forms to the voice samples, the translate menu and the live call.
 */

export interface Language {
  code: string;
  /** English name. */
  name: string;
  /** Name in its own script. */
  native: string;
  /** Speech recogniser code. */
  speech: string;
  /** Badge on the translate button. */
  short: string;
  /** How translation is asked for in this script. */
  prompt: string;
  /** Sample lines in this script, for voice previews. */
  lines: string[];
  /** The mixed form in English letters (English itself has none). */
  mixed?: { label: string; short: string; prompt: string; lines: string[] };
}

const mixedPrompt = (lang: string, label: string, eg: string) =>
  `${label}: ${lang} written in English (Latin) letters, mixed with English words the way technicians type on WhatsApp, e.g. ${eg}.`;

export const LANGUAGES: Language[] = [
  {
    code: "te",
    name: "Telugu",
    native: "తెలుగు",
    speech: "te-IN",
    short: "తె",
    prompt: "Telugu, written in Telugu script.",
    lines: [
      "నమస్తే రవి గారు! ఈ job లో ఏం fix చేశారు?",
      "Capacitor మార్చాను, total ఎనిమిది వందల యాభై రూపాయలు. Bill పంపనా?",
      "Bill పంపాను. Next job కి వెళ్దాం!",
      "Supervisor కి పంపాను, కొంచెం wait చేయండి.",
    ],
    mixed: {
      label: "Tenglish",
      short: "TL",
      prompt: mixedPrompt("Telugu", "Tenglish", '"Bill pampanaa?", "Capacitor marchaanu"'),
      lines: ["Namaste Ravi garu! Ee job lo em fix chesaru?", "Capacitor marchaanu, total ₹850. Bill pampanaa?", "Bill pampaanu. Next job ki veldaam!"],
    },
  },
  {
    code: "hi",
    name: "Hindi",
    native: "हिंदी",
    speech: "hi-IN",
    short: "हि",
    prompt: "Hindi, written in Devanagari script.",
    lines: ["नमस्ते रवि जी! इस job में क्या fix किया?", "Compressor का क्या हुआ? Bill भेज दूँ?", "Bill भेज दिया। चलिए, अगले job पर चलते हैं!"],
    mixed: {
      label: "Hinglish",
      short: "HL",
      prompt: mixedPrompt("Hindi", "Hinglish", '"Bill bhej doon?", "Capacitor badal diya"'),
      lines: ["Namaste Ravi ji! Is job mein kya fix kiya?", "Capacitor badal diya, total ₹850. Bill bhej doon?", "Bill bhej diya. Chaliye, next job pe chalte hain!"],
    },
  },
  {
    code: "en",
    name: "English",
    native: "English",
    speech: "en-IN",
    short: "EN",
    prompt: "simple Indian English.",
    lines: [
      "Hi Ravi, one gas top-up, total two thousand two hundred rupees. Shall I send the bill?",
      "Bill sent. Let's head to the next job!",
      "Sent to the supervisor. You can keep talking while we wait.",
    ],
  },
  {
    code: "ta",
    name: "Tamil",
    native: "தமிழ்",
    speech: "ta-IN",
    short: "த",
    prompt: "Tamil, written in Tamil script.",
    lines: ["வணக்கம் ரவி! இந்த job-ல என்ன fix பண்ணீங்க?", "Capacitor மாத்திட்டேன், மொத்தம் எண்ணூற்று ஐம்பது ரூபாய். Bill அனுப்பட்டுமா?"],
    mixed: {
      label: "Tanglish",
      short: "TA",
      prompt: mixedPrompt("Tamil", "Tanglish", '"Bill anuppattuma?", "Capacitor maathitten"'),
      lines: ["Vanakkam Ravi! Indha job-la enna fix panneenga?", "Capacitor maathitten, total ₹850. Bill anuppattuma?"],
    },
  },
  {
    code: "kn",
    name: "Kannada",
    native: "ಕನ್ನಡ",
    speech: "kn-IN",
    short: "ಕ",
    prompt: "Kannada, written in Kannada script.",
    lines: ["ನಮಸ್ಕಾರ ರವಿ! ಈ job ಅಲ್ಲಿ ಏನು fix ಮಾಡಿದ್ರಿ?", "Capacitor ಬದಲಾಯಿಸಿದೆ, total ಎಂಟು ನೂರ ಐವತ್ತು ರೂಪಾಯಿ. Bill ಕಳಿಸ್ಲಾ?"],
    mixed: {
      label: "Kanglish",
      short: "KL",
      prompt: mixedPrompt("Kannada", "Kanglish", '"Bill kalisla?", "Capacitor change maadide"'),
      lines: ["Namaskara Ravi! Ee job alli enu fix maadidri?", "Capacitor change maadide, total ₹850. Bill kalisla?"],
    },
  },
  {
    code: "ml",
    name: "Malayalam",
    native: "മലയാളം",
    speech: "ml-IN",
    short: "മ",
    prompt: "Malayalam, written in Malayalam script.",
    lines: ["നമസ്കാരം രവി! ഈ job-ൽ എന്താണ് fix ചെയ്തത്?", "Capacitor മാറ്റി, total എണ്ണൂറ്റി അമ്പത് രൂപ. Bill അയക്കട്ടെ?"],
    mixed: {
      label: "Manglish",
      short: "ML",
      prompt: mixedPrompt("Malayalam", "Manglish", '"Bill ayakkatte?", "Capacitor maatti"'),
      lines: ["Namaskaram Ravi! Ee job-il enthaanu fix cheythathu?", "Capacitor maatti, total ₹850. Bill ayakkatte?"],
    },
  },
  {
    code: "mr",
    name: "Marathi",
    native: "मराठी",
    speech: "mr-IN",
    short: "म",
    prompt: "Marathi, written in Devanagari script.",
    lines: ["नमस्कार रवी! या job मध्ये काय fix केलं?", "Capacitor बदलला, total आठशे पन्नास रुपये. Bill पाठवू का?"],
    mixed: {
      label: "Minglish",
      short: "MI",
      prompt: mixedPrompt("Marathi", "Minglish", '"Bill pathvu ka?", "Capacitor badalla"'),
      lines: ["Namaskar Ravi! Ya job madhye kay fix kela?", "Capacitor badalla, total ₹850. Bill pathvu ka?"],
    },
  },
  {
    code: "bn",
    name: "Bengali",
    native: "বাংলা",
    speech: "bn-IN",
    short: "বা",
    prompt: "Bengali, written in Bengali script.",
    lines: ["নমস্কার রবি! এই job-এ কী fix করলেন?", "Capacitor বদলে দিয়েছি, total আটশো পঞ্চাশ টাকা। Bill পাঠিয়ে দেব?"],
    mixed: {
      label: "Benglish",
      short: "BL",
      prompt: mixedPrompt("Bengali", "Benglish", '"Bill pathiye debo?", "Capacitor change korechi"'),
      lines: ["Nomoskar Robi! Ei job-e ki fix korlen?", "Capacitor change korechi, total ₹850. Bill pathiye debo?"],
    },
  },
  {
    code: "gu",
    name: "Gujarati",
    native: "ગુજરાતી",
    speech: "gu-IN",
    short: "ગુ",
    prompt: "Gujarati, written in Gujarati script.",
    lines: ["નમસ્તે રવિ! આ job માં શું fix કર્યું?", "Capacitor બદલી નાખ્યું, total આઠસો પચાસ રૂપિયા. Bill મોકલું?"],
    mixed: {
      label: "Gujlish",
      short: "GL",
      prompt: mixedPrompt("Gujarati", "Gujlish", '"Bill moklu?", "Capacitor badli nakhyu"'),
      lines: ["Namaste Ravi! Aa job ma shu fix karyu?", "Capacitor badli nakhyu, total ₹850. Bill moklu?"],
    },
  },
  {
    code: "pa",
    name: "Punjabi",
    native: "ਪੰਜਾਬੀ",
    speech: "pa-IN",
    short: "ਪੰ",
    prompt: "Punjabi, written in Gurmukhi script.",
    lines: ["ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਰਵੀ ਜੀ! ਇਸ job ਵਿੱਚ ਕੀ fix ਕੀਤਾ?", "Capacitor ਬਦਲ ਦਿੱਤਾ, total ਅੱਠ ਸੌ ਪੰਜਾਹ ਰੁਪਏ. Bill ਭੇਜ ਦਿਆਂ?"],
    mixed: {
      label: "Punglish",
      short: "PL",
      prompt: mixedPrompt("Punjabi", "Punglish", '"Bill bhej diyan?", "Capacitor badal ditta"'),
      lines: ["Sat Sri Akal Ravi ji! Is job vich ki fix kitta?", "Capacitor badal ditta, total ₹850. Bill bhej diyan?"],
    },
  },
  {
    code: "or",
    name: "Odia",
    native: "ଓଡ଼ିଆ",
    speech: "or-IN",
    short: "ଓ",
    prompt: "Odia, written in Odia script.",
    lines: ["ନମସ୍କାର ରବି! ଏହି job ରେ କଣ fix କଲେ?", "Capacitor ବଦଳାଇଲି, total ଆଠ ଶହ ପଚାଶ ଟଙ୍କା. Bill ପଠାଇବି?"],
    mixed: {
      label: "Odia (Roman)",
      short: "OR",
      prompt: mixedPrompt("Odia", "Romanised Odia", '"Bill pathaibi?", "Capacitor badalaili"'),
      lines: ["Namaskar Rabi! Ehi job re kana fix kale?", "Capacitor badalaili, total ₹850. Bill pathaibi?"],
    },
  },
  {
    code: "ur",
    name: "Urdu",
    native: "اردو",
    speech: "ur-IN",
    short: "اُ",
    prompt: "Urdu, written in Urdu (Nastaliq) script.",
    lines: ["السلام علیکم روی صاحب! اس job میں کیا fix کیا؟", "Capacitor بدل دیا، total آٹھ سو پچاس روپے۔ Bill بھیج دوں؟"],
    mixed: {
      label: "Roman Urdu",
      short: "RU",
      prompt: mixedPrompt("Urdu", "Roman Urdu", '"Bill bhej doon?", "Capacitor badal diya"'),
      lines: ["Assalam alaikum Ravi sahab! Is job mein kya fix kiya?", "Capacitor badal diya, total ₹850. Bill bhej doon?"],
    },
  },
];

export const DEFAULT_LANGS = ["te", "hi", "en"];

export const langByCode = (code: string) => LANGUAGES.find((l) => l.code === code);

/** One form of a language: its own script ("te") or the mixed English-letters form ("te-latn"). */
export interface LangVariant {
  id: string;
  code: string;
  label: string;
  /** What the voice-sample tab shows. */
  tab: string;
  /** Second line in the translate menu. */
  sub: string;
  short: string;
  prompt: string;
  lines: string[];
  rtl?: boolean;
}

export function variantsOf(l: Language): LangVariant[] {
  const out: LangVariant[] = [
    { id: l.code, code: l.code, label: l.code === "en" ? "English" : `${l.name}`, tab: l.native, sub: l.code === "en" ? "Simple Indian English" : l.native, short: l.short, prompt: l.prompt, lines: l.lines, rtl: l.code === "ur" },
  ];
  if (l.mixed) {
    out.push({
      id: `${l.code}-latn`,
      code: l.code,
      label: l.mixed.label,
      tab: l.mixed.label,
      sub: `${l.name} in English letters`,
      short: l.mixed.short,
      prompt: l.mixed.prompt,
      lines: l.mixed.lines,
    });
  }
  return out;
}

/** Every form of every language, by id. */
export const VARIANTS: Record<string, LangVariant> = Object.fromEntries(LANGUAGES.flatMap(variantsOf).map((v) => [v.id, v]));

/** Forms of the chosen languages, in the order of LANGUAGES. */
export const variantsFor = (codes: string[]) => LANGUAGES.filter((l) => codes.includes(l.code)).flatMap(variantsOf);
