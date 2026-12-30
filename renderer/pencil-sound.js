'use strict';

// The sound of a pencil on toned paper, made on the spot. There is no
// recording: it is noise shaped the way paper shapes it, and it follows the
// hand. A fast stroke is louder and brighter, a slow one is soft and dark,
// and a hand that stops is silent.
//
//   const sound = new PencilSound();
//   sound.down();                  the tip touches the paper
//   sound.move(distance, elapsed); pixels moved, in how many milliseconds
//   sound.up();                    the tip leaves the paper

const PENCIL = {
  volume: 0.15,      // of the whole pencil, 0 to 1
  fullSpeed: 1.6,    // pixels per millisecond that count as a fast stroke
  low: 700,          // Hz. Under this there is only the table, not the pencil
  bite: 2600,        // Hz. Where graphite catches the tooth of the paper
  dark: 2400,        // Hz. The brightest part of a slow stroke
  bright: 7200,      // Hz. The brightest part of a fast stroke
  grit: 1.5,         // how uneven the paper is
  tap: 0.22          // the tip landing on the paper
};

class PencilSound {
  // context: an AudioContext. pencil: any of the numbers above, to change it.
  constructor(context = new AudioContext({ latencyHint: 'interactive' }), pencil = {}) {
    this.context = context;
    this.pencil = { ...PENCIL, ...pencil };
    const { low, bite, dark, volume } = this.pencil;

    this.paper = context.createBufferSource();
    this.paper.buffer = this._paper(4);
    this.paper.loop = true;

    const highpass = this._filter('highpass', low, 0.7);
    const tooth = this._filter('peaking', bite, 0.8, 7);
    this.tone = this._filter('lowpass', dark, 0.5);
    this.level = context.createGain();
    this.level.gain.value = 0;
    this.out = context.createGain();
    this.out.gain.value = volume;

    this.paper.connect(highpass).connect(tooth).connect(this.tone).connect(this.level).connect(this.out);
    this.out.connect(context.destination);
    this.paper.start();
  }

  _filter(type, frequency, Q, gain = 0) {
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = Q;
    filter.gain.value = gain;
    return filter;
  }

  // Noise that comes and goes many times a second, as the tip crosses the
  // hills and valleys of the paper.
  _paper(seconds) {
    const rate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, seconds * rate, rate);
    const data = buffer.getChannelData(0);
    const smooth = Math.exp(-2 * Math.PI * 160 / rate);
    let hill = 0;
    for (let i = 0; i < data.length; i++) {
      hill = hill * smooth + (Math.random() * 2 - 1) * (1 - smooth);
      const height = Math.min(1, Math.abs(hill) * 14) ** this.pencil.grit;
      data[i] = (Math.random() * 2 - 1) * (0.25 + 0.75 * height);
    }
    return buffer;
  }

  down(at = this.context.currentTime) {
    if (this.context.state === 'suspended' && this.context.resume) {
      this.context.resume().catch(() => {}); // no sound is better than an error
    }
    // No two strokes land on the same spot of the paper.
    this.paper.playbackRate.setValueAtTime(0.92 + Math.random() * 0.16, at);

    const tip = this.context.createBufferSource();
    tip.buffer = this.paper.buffer;
    const wood = this._filter('bandpass', 850, 1.1);
    const hit = this.context.createGain();
    hit.gain.setValueAtTime(this.pencil.tap, at);
    hit.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
    tip.connect(wood).connect(hit).connect(this.out);
    tip.start(at, Math.random() * 3, 0.05);
  }

  move(distance, elapsed, at = this.context.currentTime) {
    const speed = Math.min(1, distance / Math.max(elapsed, 1) / this.pencil.fullSpeed);
    const { dark, bright } = this.pencil;
    this.tone.frequency.setTargetAtTime(dark + (bright - dark) * speed, at, 0.02);
    const level = this.level.gain;
    level.cancelScheduledValues(at);
    level.setTargetAtTime(speed ** 0.6, at, 0.012);
    // If no more movement comes, the hand has stopped: go quiet by itself.
    level.setTargetAtTime(0, at + 0.05, 0.03);
  }

  up(at = this.context.currentTime) {
    this.level.gain.cancelScheduledValues(at);
    this.level.gain.setTargetAtTime(0, at, 0.018);
  }
}
