// All sound is synthesised with WebAudio: an engine hum whose pitch follows
// speed, a skid noise, countdown beeps, a lap chime and a finish fanfare.
// No audio files, no network. Mute is a toggle the loop calls.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseBuf = null;
  let muted = false;

  function ensure() {
    if (ctx !== null) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur, type, vol, when = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  return {
    /** Call on the first user gesture; also (re)starts the engine hum. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    /** Engine hum follows speed 0..1; silent when muted or not started. */
    engine(speedFrac, running) {
      if (!ensure()) return;
      if (muted || !running) {
        engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        return;
      }
      engineOsc.frequency.setTargetAtTime(55 + speedFrac * 165, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(0.045 + speedFrac * 0.05, ctx.currentTime, 0.08);
    },
    /** Short skid burst while sliding. */
    skid() {
      if (!ensure() || muted) return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      src.stop(ctx.currentTime + 0.2);
    },
    countBeep(final) {
      beep(final ? 880 : 440, 0.16, 'sine', 0.18);
    },
    lapChime() {
      beep(660, 0.14, 'triangle', 0.16);
      beep(990, 0.22, 'triangle', 0.16, 0.12);
    },
    finish() {
      beep(523, 0.18, 'triangle', 0.18);
      beep(659, 0.18, 'triangle', 0.18, 0.16);
      beep(784, 0.18, 'triangle', 0.18, 0.32);
      beep(1047, 0.4, 'triangle', 0.2, 0.48);
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
