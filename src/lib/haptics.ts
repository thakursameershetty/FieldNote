/**
 * Haptics for the phone. Android Chrome has the Vibration API; iPhone Safari has none, but
 * toggling a hidden `<input switch>` plays the system tick (iOS 18+), so that stands in.
 * Desktop: nothing. Every call is safe anywhere and never throws.
 *
 * One tick per tap is played for every button, link, tab and chip by a document-wide
 * listener (`installHaptics`). Give an element `data-haptic="success" | "warning" | …`
 * to play that instead, or `data-haptic="off"` to stay quiet.
 */
export type Haptic =
  "tap" | "select" | "press" | "release" | "success" | "warning" | "error";

// Android patterns, in ms: short and crisp, so it feels like a click, not a buzz.
const PATTERN: Record<Haptic, number | number[]> = {
  tap: 6,
  select: 4,
  press: 14,
  release: 6,
  success: [8, 60, 16],
  warning: [16, 80, 16],
  error: [22, 50, 22, 50, 30],
};
// iPhone only has the one tick: repeat it for the patterns that mean something.
const IOS_TICKS: Record<Haptic, number> = {
  tap: 1,
  select: 1,
  press: 1,
  release: 1,
  success: 2,
  warning: 2,
  error: 3,
};

const KEY = "fieldnote:haptics";
let last = 0;
let iosSwitch: HTMLLabelElement | null = null;

const canVibrate = () =>
  typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
const touchPhone = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(pointer: coarse)").matches;
export const hapticsOn = () =>
  typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "off";
export const setHapticsOn = (on: boolean) =>
  localStorage.setItem(KEY, on ? "on" : "off");

function iosTick() {
  if (!iosSwitch) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.append(input);
    label.setAttribute("aria-hidden", "true");
    label.style.cssText =
      "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    document.body.append(label);
    iosSwitch = label;
  }
  iosSwitch.click();
}

export function haptic(kind: Haptic = "tap") {
  try {
    if (!hapticsOn() || !touchPhone()) return;
    last = Date.now();
    if (canVibrate()) {
      navigator.vibrate(PATTERN[kind]);
      return;
    }
    for (let i = 0; i < IOS_TICKS[kind]; i++) {
      if (i === 0) iosTick();
      else setTimeout(iosTick, i * 90);
    }
  } catch {
    // Haptics are a nicety; never let them break a tap.
  }
}

const TAPPABLE =
  'button, a[href], summary, select, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="checkbox"], [role="option"], [role="menuitem"], input[type="checkbox"], input[type="radio"]';
const SELECTS =
  '[role="tab"], [role="radio"], [role="option"], [role="switch"], [role="checkbox"], select, input[type="checkbox"], input[type="radio"]';

/** One tick for every tap on something tappable, document-wide. Call once. */
export function installHaptics() {
  const onClick = (e: MouseEvent) => {
    const t = e.target as Element | null;
    if (!t || !e.isTrusted || iosSwitch?.contains(t)) return;
    // Something more specific (a hold-to-talk press, a decision) just played.
    if (Date.now() - last < 120) return;
    const el = t.closest(TAPPABLE);
    if (!el || el.matches(":disabled, [aria-disabled='true']")) return;
    const own = el.closest("[data-haptic]")?.getAttribute("data-haptic");
    if (own === "off") return;
    haptic((own as Haptic | null) ?? (el.matches(SELECTS) ? "select" : "tap"));
  };
  document.addEventListener("click", onClick, { capture: true });
  return () =>
    document.removeEventListener("click", onClick, { capture: true });
}
