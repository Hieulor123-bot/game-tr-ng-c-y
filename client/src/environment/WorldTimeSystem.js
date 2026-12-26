const DEFAULT_DAY_SECONDS = 4 * 60 * 60;
const DEFAULT_NIGHT_SECONDS = 30 * 60;
const EPOCH_UTC_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

const MOON_PHASES = [
  { id: 'new', name: 'Trăng non', illumination: 0.04 },
  { id: 'waxing-crescent', name: 'Trăng lưỡi liềm đầu tháng', illumination: 0.22 },
  { id: 'first-quarter', name: 'Bán nguyệt đầu tháng', illumination: 0.50 },
  { id: 'waxing-gibbous', name: 'Trăng khuyết lớn đầu tháng', illumination: 0.76 },
  { id: 'full', name: 'Trăng tròn', illumination: 1.00 },
  { id: 'waning-gibbous', name: 'Trăng khuyết lớn cuối tháng', illumination: 0.76 },
  { id: 'last-quarter', name: 'Bán nguyệt cuối tháng', illumination: 0.50 },
  { id: 'waning-crescent', name: 'Trăng lưỡi liềm cuối tháng', illumination: 0.22 }
];

function clamp01(value) {
  return Math.min(1, Math.max(0, Number(value) || 0));
}

function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / Math.max(0.000001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export class WorldTimeSystem {
  constructor({ daySeconds = DEFAULT_DAY_SECONDS, nightSeconds = DEFAULT_NIGHT_SECONDS } = {}) {
    this.daySeconds = Math.max(60, Number(daySeconds) || DEFAULT_DAY_SECONDS);
    this.nightSeconds = Math.max(60, Number(nightSeconds) || DEFAULT_NIGHT_SECONDS);
    this.cycleSeconds = this.daySeconds + this.nightSeconds;
    this.serverOffsetMs = 0;
    this.state = this.compute(Date.now());
  }

  syncServerTime(serverTime) {
    const value = Number(serverTime);
    if (Number.isFinite(value) && value > 0) this.serverOffsetMs = value - Date.now();
    return this.update();
  }

  compute(nowMs) {
    const syncedNowMs = Number(nowMs) + this.serverOffsetMs;
    const elapsedSeconds = Math.max(0, (syncedNowMs - EPOCH_UTC_MS) / 1000);
    const cycleIndex = Math.floor(elapsedSeconds / this.cycleSeconds);
    const cycleTime = ((elapsedSeconds % this.cycleSeconds) + this.cycleSeconds) % this.cycleSeconds;
    const isNight = cycleTime >= this.daySeconds;
    const segmentProgress = isNight
      ? (cycleTime - this.daySeconds) / this.nightSeconds
      : cycleTime / this.daySeconds;

    // Dawn and dusk are blended into the long daylight segment so transitions remain soft.
    const dawn = !isNight ? smoothstep(0, 0.08, segmentProgress) : 0;
    const dusk = !isNight ? 1 - smoothstep(0.88, 1, segmentProgress) : 0;
    const daylight = isNight ? 0 : Math.min(dawn, dusk);
    const nightStrength = isNight
      ? Math.min(smoothstep(0, 0.12, segmentProgress), 1 - smoothstep(0.82, 1, segmentProgress))
      : 1 - daylight;

    const nightIndex = isNight ? cycleIndex : Math.max(0, cycleIndex - 1);
    const phaseIndex = ((nightIndex % MOON_PHASES.length) + MOON_PHASES.length) % MOON_PHASES.length;
    const moonPhase = MOON_PHASES[phaseIndex];
    const bloodMoon = isNight && ((nightIndex + 1) % 8 === 0);

    return {
      nowMs: Number(nowMs),
      cycleIndex,
      cycleTime,
      cycleProgress: cycleTime / this.cycleSeconds,
      segmentProgress: clamp01(segmentProgress),
      isNight,
      daylight: clamp01(daylight),
      nightStrength: clamp01(nightStrength),
      nightIndex,
      moonPhaseIndex: phaseIndex,
      moonPhase,
      bloodMoon,
      daySeconds: this.daySeconds,
      nightSeconds: this.nightSeconds,
      secondsUntilTransition: isNight
        ? this.nightSeconds - (cycleTime - this.daySeconds)
        : this.daySeconds - cycleTime
    };
  }

  update(nowMs = Date.now()) {
    this.state = this.compute(nowMs);
    return this.state;
  }

}

export { MOON_PHASES, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS };
