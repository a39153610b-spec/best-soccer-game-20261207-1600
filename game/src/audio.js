// Synthesised sound only: no audio files are shipped. Every sound is a short WebAudio
// blip made on first use, and every call is a no-op until the player has pressed a key,
// so the game never tries to play before a gesture. In screenshot mode nothing plays.
export function createAudio() {
  let context = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      return null;
    }
    return context;
  }

  function tone(frequency, duration, type, gainValue, when) {
    const ctx = ensure();
    if (ctx === null) return;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(gainValue, ctx.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(ctx.currentTime + when);
    oscillator.stop(ctx.currentTime + when + duration);
  }

  function noise(duration, gainValue, frequency) {
    const ctx = ensure();
    if (ctx === null) return;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  }

  return {
    /** Unlock the audio context from a user gesture. */
    unlock() { ensure(); },
    kick() { tone(140, 0.08, 'sine', 0.25, 0); noise(0.06, 0.12, 900); },
    pass() { tone(320, 0.06, 'sine', 0.12, 0); },
    whistle(long) {
      tone(2350, long ? 0.5 : 0.16, 'square', 0.06, 0);
      if (long) tone(2350, 0.4, 'square', 0.06, 0.55);
    },
    /** The crowd rises when a goal goes in: filtered noise that swells, then settles. */
    cheer() { noise(1.4, 0.22, 1100); tone(520, 0.5, 'sine', 0.05, 0.1); },
  };
}
