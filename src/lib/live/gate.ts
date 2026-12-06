/**
 * Decides which mic audio reaches the model.
 *
 * The phone keeps listening all the time, but sound that is just the room
 * (a drill, a fan, a TV across the room, people further away) is sent as
 * silence, so the model's turn detection never fires on it. Speech close to the
 * phone is clearly louder than that background and goes through untouched.
 *
 * - auto:   reads the room and picks normal or noisy by itself (default).
 * - normal: a gentle gate (about 4 dB over the room) for everyday sites.
 * - noisy:  a stricter gate (about 10 dB, and close to the technician's own level) for loud sites.
 * - hold:   only while the technician holds the talk button (walkie-talkie style).
 *
 * A short pre-roll keeps the first syllable when the gate opens, and a
 * hangover keeps the last one when it closes.
 */
export type MicMode = "auto" | "normal" | "noisy" | "hold";

/** What Auto decided, and why (shown to the technician). */
export type RoomReason = "quiet" | "machine" | "voices" | "very_loud";

const CHUNK_MS = 40;
const PREROLL = 6; // 240 ms
const SETTINGS: Record<"normal" | "noisy" | "hold", { ratio: number; min: number; hangMs: number }> = {
  normal: { ratio: 1.6, min: 0.008, hangMs: 700 },
  noisy: { ratio: 3.2, min: 0.02, hangMs: 500 },
  hold: { ratio: 0, min: 0, hangMs: 300 },
};

/** Close-to-phone speech is at least this loud; used to learn the technician's own level. */
const NEAR_MIN = 0.05;

export class SpeechGate {
  mode: MicMode = "auto";
  /** Rolling estimate of the room's level when nobody is talking to the phone. */
  floor = 0.01;
  held = false;
  /** True while the room has been loud for a while. */
  loud = false;
  /** Speech can barely rise above the noise: Hold to talk is the better choice. */
  suggestHold = false;
  /** What Auto is doing now. */
  autoLevel: "normal" | "noisy" = "normal";
  reason: RoomReason = "quiet";
  /** Typical level of the technician's voice, learned from his loudest phrases. */
  nearLevel = 0;

  private openUntil = 0;
  private wasOpen = false;
  private preroll: ArrayBuffer[] = [];
  private loudMs = 0;
  private quietMs = 0;
  private veryLoudMs = 0;
  /** Short-term level, to tell steady machine noise from speech (speech rises and falls with every word). */
  private shortAvg = 0.01;
  private steadyMs = 0;
  /** Builds up while other, quieter voices keep talking; drains when they stop. */
  private chatter = 0;
  private calmMs = 0;
  private segPeak = 0;
  private segMs = 0;
  private segSteadyMs = 0;
  /** The last phrase that got through, so the session can confirm it was the technician. */
  private last = { peak: 0, endedAt: 0, counted: 0 };

  /**
   * The model just answered: the phrase before was the technician talking to it.
   * Learn his level from it (even a soft voice) and take back any "other voices" score it added.
   */
  confirmSpeaker(now: number) {
    if (!this.last.peak || now - this.last.endedAt > 6000) return;
    this.nearLevel = this.nearLevel ? this.nearLevel * 0.6 + this.last.peak * 0.4 : this.last.peak;
    this.chatter = Math.max(0, this.chatter - this.last.counted - 1000);
    this.last = { peak: 0, endedAt: 0, counted: 0 };
    // It was him all along, not other voices: relax right away.
    if (this.mode === "auto" && this.chatter < 500 && !this.suggestHold) {
      this.autoLevel = "normal";
      this.reason = this.loud ? "machine" : "quiet";
    }
  }

  setHeld(held: boolean, now: number) {
    if (!held && this.held) this.openUntil = now + SETTINGS.hold.hangMs;
    this.held = held;
  }

  /** The gate actually in use right now. */
  get effective(): "normal" | "noisy" | "hold" {
    return this.mode === "auto" ? this.autoLevel : this.mode;
  }

  /**
   * Feed one 40 ms chunk. Returns the chunks to send as real audio (pre-roll
   * included when the gate just opened), or null to send silence instead.
   */
  push(pcm: ArrayBuffer, rms: number, now: number): ArrayBuffer[] | null {
    // Steady sound (drill, compressor, fan) stays within ±30% of its recent level; speech doesn't.
    this.shortAvg = this.shortAvg * 0.8 + rms * 0.2;
    this.steadyMs = Math.abs(rms - this.shortAvg) < this.shortAvg * 0.3 ? this.steadyMs + CHUNK_MS : 0;
    const steady = this.steadyMs >= 600;

    // Follow the room: drop quickly when it gets quieter; rise fast for steady noise, slowly otherwise
    // (so a long sentence never turns into "room").
    const rise = steady ? 0.04 : 0.003;
    this.floor = rms < this.floor ? this.floor * 0.85 + rms * 0.15 : this.floor * (1 - rise) + rms * rise;
    this.floor = Math.max(0.002, Math.min(0.2, this.floor));

    this.readRoom(rms, steady, this.wasOpen);

    const eff = this.effective;
    const s = SETTINGS[eff];
    // Strict: other voices are around. Once the technician's own level is known, only speech
    // near it counts (and the room term relaxes, so his voice over a machine still gets through).
    const threshold =
      eff === "noisy" && this.nearLevel
        ? Math.max(s.min, this.floor * 2, this.nearLevel * 0.4)
        : Math.max(s.min, this.floor * s.ratio);

    const speaking = eff === "hold" ? this.held : rms > threshold;
    if (speaking) this.openUntil = now + s.hangMs;
    const open = speaking || now < this.openUntil;

    // Each phrase that got through: loud and clear is the technician (learn his level);
    // one that never got near his level is someone or something further away.
    if (open) {
      this.segPeak = Math.max(this.segPeak, rms);
      this.segMs += CHUNK_MS;
      if (steady) this.segSteadyMs += CHUNK_MS;
    } else if (this.wasOpen) {
      // Mostly steady noise (a machine starting up) says nothing about voices.
      const machine = this.segSteadyMs > this.segMs * 0.5;
      let counted = 0;
      if (eff !== "hold" && !machine) {
        if (this.segPeak >= Math.max(NEAR_MIN, this.nearLevel * 0.6)) {
          this.nearLevel = this.nearLevel ? this.nearLevel * 0.7 + this.segPeak * 0.3 : this.segPeak;
          this.chatter = Math.max(0, this.chatter - 1000);
        } else if (this.segMs >= 400 && this.segPeak < this.ceiling) {
          counted = this.segMs;
          this.chatter = Math.min(6000, this.chatter + counted);
        }
      }
      if (!machine) this.last = { peak: this.segPeak, endedAt: now, counted };
      this.segPeak = 0;
      this.segMs = 0;
      this.segSteadyMs = 0;
    }

    if (open) {
      const out = this.wasOpen ? [pcm] : [...this.preroll, pcm];
      this.preroll = [];
      this.wasOpen = true;
      return out;
    }
    this.wasOpen = false;
    this.preroll.push(pcm);
    if (this.preroll.length > PREROLL) this.preroll.shift();
    return null;
  }

  /** Work out what kind of place this is, and (in Auto) pick the gate. */
  private get ceiling() {
    return this.nearLevel ? this.nearLevel * 0.45 : NEAR_MIN;
  }

  private readRoom(rms: number, steady: boolean, inPhrase: boolean) {
    // Loud background for 3 s on, 5 s of calm off.
    if (this.floor > 0.035) {
      this.loudMs += CHUNK_MS;
      this.quietMs = 0;
      if (this.loudMs > 3000) this.loud = true;
    } else {
      this.quietMs += CHUNK_MS;
      this.loudMs = 0;
      if (this.quietMs > 5000) this.loud = false;
    }

    // So loud that even a close voice barely rises above it.
    const veryLoud = this.floor > 0.1 || (this.nearLevel > 0 && this.floor > this.nearLevel * 0.5);
    this.veryLoudMs = veryLoud ? this.veryLoudMs + CHUNK_MS : Math.max(0, this.veryLoudMs - 2 * CHUNK_MS);
    this.suggestHold = this.veryLoudMs > 3000;

    // Other voices the gate is holding back: speech-like (not steady) sound above the room,
    // clearly quieter than the technician. (Phrases that got through are judged as a whole in push.)
    const otherVoice = !inPhrase && !steady && rms > this.floor * 1.6 && rms > 0.008 && rms < this.ceiling;
    // Drains slowly while there's sound, faster in real quiet.
    const drain = rms < this.floor * 1.6 ? CHUNK_MS : CHUNK_MS / 4;
    this.chatter = otherVoice ? Math.min(6000, this.chatter + CHUNK_MS) : Math.max(0, this.chatter - drain);

    if (this.mode !== "auto") {
      this.reason = this.suggestHold ? "very_loud" : this.chatter > 2500 ? "voices" : this.loud ? "machine" : "quiet";
      return;
    }
    // Only other voices make Auto strict. Machine noise is handled by following the room;
    // when it's too loud even for that, Auto suggests Hold to talk instead.
    const busy = this.chatter > 2500;
    if (busy) {
      this.autoLevel = "noisy";
      this.calmMs = 0;
    } else if (this.autoLevel === "noisy") {
      // Go back to gentle only after a calm spell, so it doesn't flip back and forth.
      this.calmMs += CHUNK_MS;
      if (this.calmMs > 6000 && this.chatter < 500) this.autoLevel = "normal";
    }
    this.reason = this.suggestHold ? "very_loud" : this.chatter > 2500 || this.autoLevel === "noisy" ? "voices" : this.loud ? "machine" : "quiet";
  }
}
