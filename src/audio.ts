// Áudio sintetizado: nenhum arquivo, nenhuma licença.
export class Sfx {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private vol = 0.5;
  private noiseBuf: AudioBuffer | null = null;
  private musicBus: GainNode | null = null;
  private musicTimer = 0;
  private fireLevel = 0;
  private fireTimer = 0;
  private musicMode: 'surface' | 'mine' = 'surface';
  private musicFilter: BiquadFilterNode | null = null;
  private musicIdx = 0;
  private scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25];

  setVolume(v: number) {
    this.vol = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.vol;
  }

  init() {
    if (this.ac) {
      if (this.ac.state === 'suspended') void this.ac.resume();
      return;
    }
    try {
      const AC: typeof AudioContext =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ac = new AC();
      const master = ac.createGain();
      master.gain.value = this.vol;
      master.connect(ac.destination);

      const len = Math.floor(ac.sampleRate * 0.5);
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.ac = ac;
      this.master = master;
      this.noiseBuf = buf;
    } catch {
      /* sem áudio */
    }
  }

  private burst(dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass') {
    const ac = this.ac, master = this.master;
    if (!ac || !master || !this.noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain();
    const t = ac.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', slideTo?: number, delay = 0) {
    const ac = this.ac, master = this.master;
    if (!ac || !master) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  /* ------------------------------------------------------------ ferramentas */

  dig(tier: number) {
    if (tier <= 1) {
      this.burst(0.07, 1100, 1.3, 0.08);
    } else if (tier === 2) {
      this.burst(0.055, 1800, 2.2, 0.075);
      this.tone(220, 0.05, 0.02, 'square');
    } else {
      // perfuratriz: zumbido curto
      this.tone(90, 0.13, 0.05, 'sawtooth', 70);
      this.burst(0.1, 2600, 0.8, 0.05);
    }
  }

  breakRock(rock: number) {
    this.burst(0.22, 820 - rock * 160, 0.7, 0.15, 'lowpass');
    this.tone(120 - rock * 10, 0.13, 0.1, 'sine', 58);
    this.burst(0.06, 3000, 1.5, 0.04);
  }

  ore(pitch: number) {
    this.tone(pitch, 0.34, 0.1);
    this.tone(pitch * 2, 0.2, 0.045, 'sine', undefined, 0.012);
  }

  pickup() { this.tone(820, 0.055, 0.05, 'triangle', 1240); }
  dropItem() { this.tone(560, 0.07, 0.05, 'triangle', 300); }

  deposit() {
    this.tone(523, 0.12, 0.07, 'triangle');
    this.tone(659, 0.12, 0.07, 'triangle', undefined, 0.07);
    this.tone(784, 0.22, 0.08, 'triangle', undefined, 0.14);
  }

  blocked() { this.burst(0.07, 320, 1.0, 0.06); }

  /** ambiente de acampamento: crepitar proporcional ? dist?ncia (0..1) */
  /** ambiente de acampamento: s? crepitar, bem esparso e discreto (0..1) */
  setCampfire(level: number) {
    const alvo = Math.max(0, Math.min(1, level));
    if (alvo > this.fireLevel + 0.02 && this.fireLevel < 0.02 && this.ac) {
      // come?a a crepitar quando o jogador chega perto
      this.scheduleCrackle();
    }
    this.fireLevel = alvo;
  }

  private scheduleCrackle() {
    if (this.fireTimer) window.clearTimeout(this.fireTimer);
    const delay = 260 + Math.random() * 950;
    this.fireTimer = window.setTimeout(() => {
      const v = this.fireLevel;
      if (v > 0.05) {
        // estalos curtos e bem baixos: mais altos, mais discretos
        const f = 1400 + Math.random() * 2800;
        const vol = (0.006 + Math.random() * 0.012) * v;
        this.burst(0.02 + Math.random() * 0.035, f, 2.0, vol, 'bandpass');
        if (Math.random() < 0.1) {
          this.burst(0.09, 300 + Math.random() * 260, 1.1, 0.012 * v, 'lowpass');
        }
      }
      if (this.fireLevel > 0.02) this.scheduleCrackle();
      else this.fireTimer = 0;
    }, delay);
  }

  /** whoosh de atravessar o portal */
  enterPortal() {
    // subida et?rea: fundamental, quinta e oitava em glissando
    this.tone(65, 1.7, 0.085, 'sine', 392);
    this.tone(130.8, 1.6, 0.045, 'sine', 587.3, 0.04);
    this.tone(196, 1.5, 0.03, 'triangle', 784, 0.1);
    this.burst(1.2, 820, 1.2, 0.045, 'bandpass');
    // sino distante, com cauda longa
    this.tone(1318.5, 2.6, 0.028, 'sine', 1318.5, 0.22);
    this.tone(1975.5, 2.2, 0.014, 'sine', 1975.5, 0.28);
  }

  portal() {
    this.tone(180, 0.9, 0.09, 'sine', 720);
    this.tone(270, 0.9, 0.05, 'sine', 1080, 0.05);
    this.burst(0.7, 1200, 0.6, 0.06, 'bandpass');
  }

  footstep(surface: 'grass' | 'stone' | 'wood') {
    const f = surface === 'grass' ? 900 : surface === 'stone' ? 1600 : 700;
    this.burst(0.07, f + Math.random() * 300, 1.1, surface === 'grass' ? 0.035 : 0.05, 'bandpass');
    if (surface !== 'grass') this.tone(140, 0.05, 0.02, 'sine', 90);
  }

  /* ------------------------------------------------------------ música */

  /** trilha: superf?cie tranquila, mina tensa */
  startMusic() {
    const ac = this.ac, master = this.master;
    if (!ac || !master || this.musicBus) return;

    const bus = ac.createGain();
    bus.gain.value = 0.0001;
    bus.connect(master);
    bus.gain.exponentialRampToValueAtTime(0.165, ac.currentTime + 5);
    this.musicBus = bus;

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.7;
    filter.connect(bus);
    this.musicFilter = filter;

    const lfo = ac.createOscillator();
    const lfoGain = ac.createGain();
    lfo.frequency.value = 0.045;
    lfoGain.gain.value = 240;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    this.musicIdx = 0;
    const tick = () => {
      if (!this.musicBus) return;
      const dur = this.musicMode === 'mine' ? 11.5 : 9.4;
      this.playChord(dur);
      this.musicTimer = window.setTimeout(tick, dur * 1000);
    };
    tick();
  }

  setMusicMode(mode: 'surface' | 'mine') {
    if (mode === this.musicMode) return;
    this.musicMode = mode;
    this.musicIdx = 0;
    const ac = this.ac;
    if (!ac || !this.musicFilter) return;
    const t = ac.currentTime;
    const f = this.musicFilter.frequency;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.exponentialRampToValueAtTime(mode === 'mine' ? 920 : 1150, t + 2.6);
    const bus = this.musicBus;
    if (bus) {
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(bus.gain.value, t);
      bus.gain.exponentialRampToValueAtTime(mode === 'mine' ? 0.21 : 0.165, t + 2.2);
    }
  }

  private playChord(dur: number) {
    const ac = this.ac, bus = this.musicBus;
    if (!ac || !bus) return;
    const t = ac.currentTime;
    const mine = this.musicMode === 'mine';

    // progress?es bem diferentes: maior/luminoso vs menor/dissonante
    const surfaceChords = [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0],
      [196.0, 246.94, 293.66],
    ];
    const mineChords = [
      [146.83, 174.61, 220.0],
      [116.54, 146.83, 174.61],
      [110.0, 130.81, 164.81],
      [138.59, 164.81, 207.65],
    ];
    const chords = mine ? mineChords : surfaceChords;
    const chord = chords[this.musicIdx % chords.length];
    this.musicIdx++;

    const filter = this.musicFilter ?? bus;
    for (const f of chord) {
      for (const det of mine ? [-9, 0, 9] : [-5, 5]) {
        const o = ac.createOscillator();
        o.type = mine ? 'sine' : 'triangle';
        o.frequency.value = f;
        o.detune.value = det;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(mine ? 0.055 : 0.042, t + (mine ? 2.6 : 2.8));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(filter as AudioNode);
        o.start(t); o.stop(t + dur + 0.3);
      }
    }

    // baixo
    const bass = ac.createOscillator();
    bass.type = 'sine';
    bass.frequency.value = chord[0] / (mine ? 2 : 2);
    const bg = ac.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(mine ? 0.085 : 0.05, t + (mine ? 1.8 : 1.8));
    bg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    bass.connect(bg); bg.connect(bus);
    bass.start(t); bass.stop(t + dur + 0.3);

    if (mine) {
      // drone grave cont?nuo + batida lenta entre os coros
      const drone = ac.createOscillator();
      drone.type = 'sine';
      drone.frequency.value = chord[0] / 2;
      const dg = ac.createGain();
      dg.gain.setValueAtTime(0.0001, t);
      dg.gain.exponentialRampToValueAtTime(0.05, t + dur * 0.5);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      drone.connect(dg); dg.connect(bus);
      drone.start(t); drone.stop(t + dur + 0.4);

      // sussurro de rocha / goteira
      // batida de cora??o: dois golpes graves por acorde
      for (const beat of [0.8, 1.32, 2.02]) {
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(88, t + beat);
        o.frequency.exponentialRampToValueAtTime(44, t + beat + 0.26);
        const g = ac.createGain();
        const vol = beat > 1.9 ? 0.05 : 0.095;
        g.gain.setValueAtTime(0.0001, t + beat);
        g.gain.exponentialRampToValueAtTime(vol, t + beat + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + beat + 0.55);
        o.connect(g); g.connect(bus);
        o.start(t + beat); o.stop(t + beat + 0.6);
      }

      if (Math.random() < 0.7) {
        this.burst(0.5, 420 + Math.random() * 900, 2.4, 0.03, 'bandpass');
      }
      // nota aguda e estranha, bem esparsa
      if (Math.random() < 0.55) {
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.value = chord[Math.floor(Math.random() * chord.length)] * 4 * (Math.random() < 0.3 ? 1.0595 : 1);
        const g = ac.createGain();
        const st = t + 2 + Math.random() * 5;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(0.018, st + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 3.6);
        o.connect(g); g.connect(bus);
        o.start(st); o.stop(st + 3.8);
      }
      return;
    }

    // sino esparso da superf?cie
    const melodyScale = [440, 523.25, 587.33, 659.25, 783.99];
    if (Math.random() < 0.62) {
      const o = ac.createOscillator();
      o.type = 'triangle';
      o.frequency.value = melodyScale[Math.floor(Math.random() * melodyScale.length)] * 2;
      const g = ac.createGain();
      const st = t + 1.2 + Math.random() * 3;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.exponentialRampToValueAtTime(0.035, st + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 3.2);
      o.connect(g); g.connect(bus);
      o.start(st); o.stop(st + 3.4);
    }
  }

  stopMusic() {
    if (this.musicTimer) window.clearInterval(this.musicTimer);
    this.musicTimer = 0;
    if (this.musicBus && this.ac) {
      this.musicBus.gain.exponentialRampToValueAtTime(0.0001, this.ac.currentTime + 1.5);
    }
    this.musicBus = null;
  }
}
