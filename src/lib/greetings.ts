/**
 * The chat's opening line before a call, in the technician's language without a Gemini call.
 * English is the original; other languages not listed here go through /api/translate as before.
 */
export type GreetingKind = "job" | "help" | "offline" | "offline-help";

export function greetingEn(kind: GreetingKind, name: string) {
  switch (kind) {
    case "offline-help":
      return "No signal here. Camera help needs signal.";
    case "offline":
      return "No signal here. Record a voice note and I'll fill the job in when you're back online.";
    case "help":
      return `Hi ${name}, what do you need help with? Show me on camera.`;
    default:
      return `Hi ${name}, what did you fix on this job?`;
  }
}

const GREETINGS: Record<string, Record<GreetingKind, (name: string) => string>> = {
  hi: {
    job: (n) => `नमस्ते ${n}, इस जॉब पर आपने क्या ठीक किया?`,
    help: (n) => `नमस्ते ${n}, किस चीज़ में मदद चाहिए? कैमरे पर दिखाइए।`,
    offline: () => "यहाँ सिग्नल नहीं है। वॉइस नोट रिकॉर्ड कीजिए, सिग्नल आने पर जॉब भर दी जाएगी।",
    "offline-help": () => "यहाँ सिग्नल नहीं है। कैमरा मदद के लिए सिग्नल चाहिए।",
  },
  "hi-latn": {
    job: (n) => `Namaste ${n}, is job pe aapne kya theek kiya?`,
    help: (n) => `Namaste ${n}, kis cheez mein madad chahiye? Camera pe dikhaiye.`,
    offline: () => "Yahan signal nahi hai. Voice note record kijiye, signal aane pe job bhar di jayegi.",
    "offline-help": () => "Yahan signal nahi hai. Camera help ke liye signal chahiye.",
  },
  te: {
    job: (n) => `నమస్తే ${n}, ఈ జాబ్‌లో మీరు ఏం రిపేర్ చేశారు?`,
    help: (n) => `నమస్తే ${n}, దేనికి సహాయం కావాలి? కెమెరాలో చూపించండి.`,
    offline: () => "ఇక్కడ సిగ్నల్ లేదు. వాయిస్ నోట్ రికార్డ్ చేయండి, సిగ్నల్ వచ్చాక జాబ్ నింపుతాను.",
    "offline-help": () => "ఇక్కడ సిగ్నల్ లేదు. కెమెరా సహాయానికి సిగ్నల్ కావాలి.",
  },
  "te-latn": {
    job: (n) => `Namaste ${n}, ee job lo meeru em repair chesaru?`,
    help: (n) => `Namaste ${n}, deniki help kavali? Camera lo chupinchandi.`,
    offline: () => "Ikkada signal ledu. Voice note record cheyandi, signal vachaka job fill chestanu.",
    "offline-help": () => "Ikkada signal ledu. Camera help ki signal kavali.",
  },
};

/** The opening line in `lang`, if FieldNote has it built in. */
export const greetingIn = (lang: string | null, kind: GreetingKind, name: string) => (lang ? GREETINGS[lang]?.[kind]?.(name) : undefined);
