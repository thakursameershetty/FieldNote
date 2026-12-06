/**
 * Gemini's prebuilt voices, each with its own colour. The colour tints the orb
 * on the call screen, so the technician can see which voice is on.
 */

function hsl(h: number, s: number, l: number) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** Seven orb colours from a main hue and an accent hue (same shape as the default Siri palette). */
function palette(main: number, accent: number) {
  return [
    hsl(accent, 62, 60),
    hsl(accent, 48, 50),
    hsl((accent + 20) % 360, 100, 65),
    hsl((accent + 20) % 360, 100, 85),
    hsl((main + 350) % 360, 90, 79),
    hsl(main, 95, 59),
    hsl(main, 70, 35),
  ];
}

export interface Voice {
  /** Gemini's prebuilt voice id (sent to the API). */
  id: string;
  /** What the technician sees. */
  name: string;
  gender: "female" | "male";
  style: string;
  colors: string[];
}

/** Display names: Gemini's ids are Greek and star names; technicians get familiar Indian names. */
const NAMES: Record<string, [string, "female" | "male"]> = {
  Kore: ["Kavya", "female"],
  Puck: ["Arjun", "male"],
  Charon: ["Vikram", "male"],
  Fenrir: ["Kiran", "male"],
  Aoede: ["Ananya", "female"],
  Leda: ["Divya", "female"],
  Orus: ["Mahesh", "male"],
  Zephyr: ["Sneha", "female"],
  Callirrhoe: ["Meera", "female"],
  Autonoe: ["Priya", "female"],
  Enceladus: ["Rohan", "male"],
  Iapetus: ["Aditya", "male"],
  Umbriel: ["Sai", "male"],
  Algieba: ["Karthik", "male"],
  Despina: ["Sravani", "female"],
  Erinome: ["Swathi", "female"],
  Algenib: ["Raghav", "male"],
  Rasalgethi: ["Srinivas", "male"],
  Laomedeia: ["Pooja", "female"],
  Achernar: ["Keerthi", "female"],
  Alnilam: ["Venkat", "male"],
  Schedar: ["Naveen", "male"],
  Gacrux: ["Padma", "female"],
  Pulcherrima: ["Anjali", "female"],
  Achird: ["Rahul", "male"],
  Zubenelgenubi: ["Teja", "male"],
  Vindemiatrix: ["Radha", "female"],
  Sadachbia: ["Harsha", "male"],
  Sadaltager: ["Prakash", "male"],
  Sulafat: ["Sailaja", "female"],
};

const v = (id: string, style: string, main: number, accent: number): Voice => ({
  id,
  name: NAMES[id][0],
  gender: NAMES[id][1],
  style,
  colors: palette(main, accent),
});

export const DEFAULT_VOICE = "Kore";

export const VOICES: Voice[] = [
  // Kore keeps the original Siri-style orb colours.
  { id: "Kore", name: "Kavya", gender: "female", style: "Firm", colors: ["#d95b56", "#ba5046", "#ffa24c", "#ffe0b3", "#93f1ff", "#3569fa", "#193d9b"] },
  v("Puck", "Upbeat", 45, 330),
  v("Charon", "Informative", 215, 190),
  v("Fenrir", "Excitable", 15, 50),
  v("Aoede", "Breezy", 175, 120),
  v("Leda", "Youthful", 300, 20),
  v("Orus", "Firm", 235, 260),
  v("Zephyr", "Bright", 55, 170),
  v("Callirrhoe", "Easy-going", 160, 40),
  v("Autonoe", "Bright", 190, 300),
  v("Enceladus", "Breathy", 260, 200),
  v("Iapetus", "Clear", 200, 140),
  v("Umbriel", "Easy-going", 280, 330),
  v("Algieba", "Smooth", 30, 10),
  v("Despina", "Smooth", 330, 270),
  v("Erinome", "Clear", 185, 220),
  v("Algenib", "Gravelly", 25, 200),
  v("Rasalgethi", "Informative", 225, 30),
  v("Laomedeia", "Upbeat", 95, 50),
  v("Achernar", "Soft", 270, 180),
  v("Alnilam", "Firm", 210, 0),
  v("Schedar", "Even", 150, 210),
  v("Gacrux", "Mature", 20, 270),
  v("Pulcherrima", "Forward", 340, 40),
  v("Achird", "Friendly", 120, 60),
  v("Zubenelgenubi", "Casual", 250, 90),
  v("Vindemiatrix", "Gentle", 290, 190),
  v("Sadachbia", "Lively", 5, 290),
  v("Sadaltager", "Knowledgeable", 205, 160),
  v("Sulafat", "Warm", 35, 350),
];

export const VOICE_IDS = VOICES.map((x) => x.id) as [string, ...string[]];

export const voiceById = (id: string | null | undefined) => VOICES.find((x) => x.id === id) ?? VOICES[0];
