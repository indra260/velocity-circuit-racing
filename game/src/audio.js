// Velocity Circuit — sound: everything is synthesized with WebAudio, no audio files.
// A low engine hum that follows the player's speed, a skid hiss while drifting, and
// short beeps for the countdown and the finish. Silent until the player first presses
// a key, so the page never needs a gesture it does not already have.

export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let enabled = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      // Skid: looped filtered noise.
      const len = ctx.sampleRate * 0.5;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buf;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 950;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
      enabled = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur, vol) {
    if (!ensure() || !ctx) return;
    try {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur);
    } catch {
      // Sound is garnish; a failure here must never stop the race.
    }
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** Call every frame with the player's speed and drift state. */
    update(speed, drifting, racing) {
      if (!ctx || !enabled) return;
      try {
        const t = ctx.currentTime;
        const rpm = Math.min(1, Math.abs(speed) / 540);
        engineOsc.frequency.setTargetAtTime(52 + rpm * 165, t, 0.06);
        engineGain.gain.setTargetAtTime(racing ? 0.045 + rpm * 0.05 : 0, t, 0.08);
        skidGain.gain.setTargetAtTime(drifting && racing ? 0.055 : 0, t, 0.05);
      } catch {
        // Ignore audio glitches.
      }
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.34 : 0.16, 0.09);
    },
    finishBeep() {
      beep(660, 0.14, 0.09);
      setTimeout(() => beep(880, 0.2, 0.09), 140);
      setTimeout(() => beep(990, 0.3, 0.09), 320);
    },
  };
}
