// All sound is generated with WebAudio oscillators and filtered noise: no audio files,
// no network. Created lazily on the first user gesture, as browsers require.
export class SoundFX {
  constructor() {
    this.context = null;
    this.master = null;
    this.crackleNodes = null;
    this.muted = false;
  }

  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = 0.32;
    this.master.connect(this.context.destination);
  }

  tone(freqStart, freqEnd, seconds, type, volume, when = 0) {
    if (!this.context || this.muted) return;
    const t0 = this.context.currentTime + when;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  noiseBurst(seconds, volume, filterFreq) {
    if (!this.context || this.muted) return;
    const length = Math.floor(this.context.sampleRate * seconds);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.context.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
  }

  chop() { this.noiseBurst(0.09, 0.5, 900); this.tone(190, 90, 0.08, 'triangle', 0.25); }
  pickup() { this.tone(620, 940, 0.1, 'sine', 0.3); this.tone(940, 1240, 0.09, 'sine', 0.2, 0.07); }
  eat() { this.tone(420, 300, 0.09, 'sine', 0.3); this.tone(520, 380, 0.09, 'sine', 0.25, 0.1); }
  build() { this.tone(220, 220, 0.07, 'square', 0.18); this.tone(330, 330, 0.07, 'square', 0.18, 0.09); this.tone(440, 440, 0.12, 'square', 0.2, 0.18); }
  swing() { this.noiseBurst(0.12, 0.22, 2400); }
  hit() { this.tone(160, 60, 0.14, 'sawtooth', 0.3); this.noiseBurst(0.08, 0.35, 700); }
  hurt() { this.tone(300, 140, 0.22, 'sawtooth', 0.32); }
  wolfHowl() { this.tone(420, 640, 0.7, 'sine', 0.16); this.tone(640, 520, 0.5, 'sine', 0.12, 0.55); }
  wolfGrowl() { this.tone(95, 70, 0.5, 'sawtooth', 0.2); }
  dawn() { this.tone(392, 392, 0.12, 'sine', 0.2); this.tone(523, 523, 0.12, 'sine', 0.2, 0.12); this.tone(659, 659, 0.2, 'sine', 0.22, 0.24); }
  gameOver() { this.tone(330, 330, 0.25, 'triangle', 0.25); this.tone(262, 262, 0.25, 'triangle', 0.25, 0.25); this.tone(196, 160, 0.5, 'triangle', 0.25, 0.5); }

  // A looping fire crackle, kept quiet and restarted only while a campfire burns nearby.
  setFireCrackle(on) {
    if (!this.context) return;
    if (on && !this.crackleNodes) {
      const length = this.context.sampleRate * 2;
      const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = this.context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.6;
      const gain = this.context.createGain();
      gain.gain.value = 0.05;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start();
      this.crackleNodes = { source, gain };
    } else if (!on && this.crackleNodes) {
      try { this.crackleNodes.source.stop(); } catch { /* already stopped */ }
      this.crackleNodes = null;
    }
  }
}
