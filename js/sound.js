/**
 * Realistic multi-layered Web Audio synthesizer for Crossy Crew.
 * Uses formant filtering, layered filtered noise, sub-bass shockwaves,
 * metallic transients, and harmonic vocal vibrato for realistic SFX.
 */
(function (CC) {
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('crossy_crew_muted') === '1';
    this._noiseBuffer = null;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getNoiseBuffer(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buf;
    return buf;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('crossy_crew_muted', this.muted ? '1' : '0');
    return this.muted;
  }

  playHop(pitchOffset = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft sneaker thud + bouncy pop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = 240 + pitchOffset * 22 + (Math.random() * 20 - 10);
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.85, now + 0.075);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);

    // Subtle footstep rustle
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1400;
    filt.Q.value = 1.2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.045, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(ctx.destination);
    src.start(now, Math.random() * 0.5, 0.045);
  }

  playBlocked() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.07);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playCoin() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [987.77, 1318.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.13, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.23);
    });
  }

  /**
   * Realistic multi-droplet turbulent water plunge + bubble plop.
   */
  playSplash() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Deep water impact plop
    const plop = ctx.createOscillator();
    const pGain = ctx.createGain();
    plop.type = 'sine';
    plop.frequency.setValueAtTime(240, now);
    plop.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    plop.frequency.exponentialRampToValueAtTime(340, now + 0.19);
    pGain.gain.setValueAtTime(0.22, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    plop.connect(pGain);
    pGain.connect(ctx.destination);
    plop.start(now);
    plop.stop(now + 0.22);

    // 2. Turbulent splash spray (sweeping bandpass noise)
    const spray = ctx.createBufferSource();
    spray.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(380, now + 0.45);
    bp.Q.value = 0.9;
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.02, now);
    sGain.gain.linearRampToValueAtTime(0.32, now + 0.03);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    spray.connect(bp);
    bp.connect(sGain);
    sGain.connect(ctx.destination);
    spray.start(now, 0, 0.5);

    // 3. Secondary water droplets
    for (let i = 0; i < 4; i++) {
      const t = now + 0.12 + i * 0.065 + Math.random() * 0.03;
      const drop = ctx.createOscillator();
      const dGain = ctx.createGain();
      drop.type = 'sine';
      const f = 520 + Math.random() * 480;
      drop.frequency.setValueAtTime(f * 0.7, t);
      drop.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.045);
      dGain.gain.setValueAtTime(0.06, t);
      dGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      drop.connect(dGain);
      dGain.connect(ctx.destination);
      drop.start(t);
      drop.stop(t + 0.06);
    }
  }

  /**
   * Realistic car impact crunch + dual-tone automotive horn.
   */
  playSquish() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Heavy impact thud + crunch noise
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(145, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    tGain.gain.setValueAtTime(0.35, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    thud.connect(tGain);
    tGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.22);

    const crunch = ctx.createBufferSource();
    crunch.buffer = this.getNoiseBuffer(ctx);
    const cf = ctx.createBiquadFilter();
    cf.type = 'lowpass';
    cf.frequency.setValueAtTime(1900, now);
    cf.frequency.exponentialRampToValueAtTime(220, now + 0.2);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.28, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    crunch.connect(cf);
    cf.connect(cGain);
    cGain.connect(ctx.destination);
    crunch.start(now, 0.1, 0.23);

    // 2. Realistic dual-tone car horn (F4 + A4 brassy chord)
    [349.23, 440.0].forEach((freq) => {
      const h = ctx.createOscillator();
      const hf = ctx.createBiquadFilter();
      const hg = ctx.createGain();
      h.type = 'sawtooth';
      h.frequency.setValueAtTime(freq, now + 0.04);
      hf.type = 'bandpass';
      hf.frequency.value = 950;
      hf.Q.value = 1.4;
      hg.gain.setValueAtTime(0.001, now + 0.04);
      hg.gain.linearRampToValueAtTime(0.09, now + 0.06);
      hg.gain.setValueAtTime(0.085, now + 0.24);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      h.connect(hf);
      hf.connect(hg);
      hg.connect(ctx.destination);
      h.start(now + 0.04);
      h.stop(now + 0.36);
    });
  }

  /**
   * Metallic microphone clatter + subtle live-mic feedback chirp when Taylor drops her mic!
   */
  playMicDrop() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 2 metallic bounces on asphalt
    [0.14, 0.34].forEach((delay, idx) => {
      const amp = idx === 0 ? 0.2 : 0.11;
      const clank = ctx.createBufferSource();
      clank.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = idx === 0 ? 2200 : 2800;
      bp.Q.value = 6.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.09);
      clank.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      clank.start(now + delay, 0.2, 0.1);

      // Low mic-capsule bump thump through PA speaker
      const bump = ctx.createOscillator();
      const bg = ctx.createGain();
      bump.type = 'sine';
      bump.frequency.setValueAtTime(115, now + delay);
      bump.frequency.exponentialRampToValueAtTime(48, now + delay + 0.07);
      bg.gain.setValueAtTime(amp * 0.9, now + delay);
      bg.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.08);
      bump.connect(bg);
      bg.connect(ctx.destination);
      bump.start(now + delay);
      bump.stop(now + delay + 0.09);
    });

    // Brief realistic stage-mic feedback squeak
    const fb = ctx.createOscillator();
    const fbg = ctx.createGain();
    fb.type = 'sine';
    fb.frequency.setValueAtTime(2480, now + 0.16);
    fb.frequency.linearRampToValueAtTime(2560, now + 0.38);
    fbg.gain.setValueAtTime(0.001, now + 0.16);
    fbg.gain.linearRampToValueAtTime(0.055, now + 0.22);
    fbg.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    fb.connect(fbg);
    fbg.connect(ctx.destination);
    fb.start(now + 0.16);
    fb.stop(now + 0.46);
  }

  /**
   * Soft leather ball bounces when Vini Jr.'s soccer ball rolls away.
   */
  playBallRoll() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0.16, 0.42, 0.64].forEach((delay, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const base = 150 - idx * 14;
      osc.frequency.setValueAtTime(base, now + delay);
      osc.frequency.exponentialRampToValueAtTime(52, now + delay + 0.075);
      g.gain.setValueAtTime(0.16 * Math.pow(0.62, idx), now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.085);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 0.09);
    });
  }

  playTrainBell() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Metallic railroad crossing bell (fundamental + inharmonic overtone)
    [1046.5, 2112].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(i === 0 ? 0.08 : 0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    });
  }

  playTrainWhoosh() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(860, now + 0.2);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.52);
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now, 0, 0.56);
  }

  playNewBest() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.08);
      gain.gain.setValueAtTime(0.13, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.26);
    });
  }

  /**
   * Realistic punchy heavy gunshot / cannon blast for Dad's gun.
   */
  playBlaster() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sharp supersonic crack transient
    const crack = ctx.createBufferSource();
    crack.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2400, now);
    hp.Q.value = 0.7;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.45, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    crack.connect(hp);
    hp.connect(cGain);
    cGain.connect(ctx.destination);
    crack.start(now, 0, 0.07);

    // 2. Percussive gunpowder boom
    const boom = ctx.createOscillator();
    const bGain = ctx.createGain();
    boom.type = 'triangle';
    boom.frequency.setValueAtTime(190, now);
    boom.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    bGain.gain.setValueAtTime(0.42, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    boom.connect(bGain);
    bGain.connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.2);

    // 3. Reverberant shot tail
    const tail = ctx.createBufferSource();
    tail.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.28);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.26, now + 0.01);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    tail.connect(lp);
    lp.connect(tGain);
    tGain.connect(ctx.destination);
    tail.start(now, 0.2, 0.32);
  }

  /**
   * Realistic powerful soccer kick thump + air whoosh for Vini Jr.
   */
  playSoccerKick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep hollow leather-ball kick thump
    const kick = ctx.createOscillator();
    const kGain = ctx.createGain();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(165, now);
    kick.frequency.exponentialRampToValueAtTime(46, now + 0.11);
    kGain.gain.setValueAtTime(0.44, now);
    kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    kick.connect(kGain);
    kGain.connect(ctx.destination);
    kick.start(now);
    kick.stop(now + 0.14);

    // Crisp cleat-on-leather slap
    const slap = ctx.createBufferSource();
    slap.buffer = this.getNoiseBuffer(ctx);
    const sf = ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.value = 1100;
    sf.Q.value = 1.4;
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.28, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    slap.connect(sf);
    sf.connect(sGain);
    sGain.connect(ctx.destination);
    slap.start(now, 0.15, 0.05);

    // High-speed ball air whoosh
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.getNoiseBuffer(ctx);
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(700, now + 0.02);
    wf.frequency.exponentialRampToValueAtTime(1800, now + 0.16);
    wf.Q.value = 2.0;
    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.14, now + 0.02);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    whoosh.connect(wf);
    wf.connect(wGain);
    wGain.connect(ctx.destination);
    whoosh.start(now + 0.02, 0.3, 0.23);
  }

  /**
   * Realistic multi-layered cinema explosion:
   * sub-bass shockwave + low-pass blast rumble + debris crackle + metallic boom.
   */
  playExplosion() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sub-bass chest punch (95Hz -> 22Hz)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.42);
    subGain.gain.setValueAtTime(0.5, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.58);

    // 2. Massive rolling detonation rumble (waveshaped low-pass noise)
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.72);
    lp.Q.value = 1.6;

    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.01, now);
    rGain.gain.linearRampToValueAtTime(0.45, now + 0.018);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    rumble.connect(lp);
    lp.connect(rGain);
    rGain.connect(ctx.destination);
    rumble.start(now, 0, 0.82);

    // 3. Flying debris & shattering glass crackles
    for (let i = 0; i < 6; i++) {
      const t = now + 0.05 + i * 0.055 + Math.random() * 0.04;
      const deb = ctx.createBufferSource();
      deb.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1600 + Math.random() * 2400;
      bp.Q.value = 2.5;
      const dg = ctx.createGain();
      dg.gain.setValueAtTime(0.14 * Math.pow(0.78, i), t);
      dg.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      deb.connect(bp);
      bp.connect(dg);
      dg.connect(ctx.destination);
      deb.start(t, Math.random() * 0.6, 0.08);
    }
  }

  /**
   * Realistic formant-synthesized small dog / pug bark ("ARF! WOOF!") + icy time-freeze.
   */
  playBarkFreeze() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const synthSingleBark = (startTime, basePitch, duration) => {
      // Glottal pulse oscillator + rough vocal-cord growl noise
      const glottal = ctx.createOscillator();
      glottal.type = 'sawtooth';
      glottal.frequency.setValueAtTime(basePitch * 0.85, startTime);
      glottal.frequency.exponentialRampToValueAtTime(basePitch * 1.42, startTime + duration * 0.24);
      glottal.frequency.exponentialRampToValueAtTime(basePitch * 0.68, startTime + duration);

      // Slight sub-harmonic roughness
      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(basePitch * 0.5, startTime);
      sub.frequency.exponentialRampToValueAtTime(basePitch * 0.36, startTime + duration);

      // Breathy snout/mouth noise burst
      const breath = ctx.createBufferSource();
      breath.buffer = this.getNoiseBuffer(ctx);
      const breathGain = ctx.createGain();
      breathGain.gain.setValueAtTime(0.28, startTime);
      breathGain.gain.exponentialRampToValueAtTime(0.02, startTime + duration);

      const mix = ctx.createGain();
      mix.gain.setValueAtTime(0.001, startTime);
      mix.gain.linearRampToValueAtTime(0.32, startTime + 0.015);
      mix.gain.setValueAtTime(0.26, startTime + duration * 0.48);
      mix.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      glottal.connect(mix);
      sub.connect(mix);
      breath.connect(breathGain);
      breathGain.connect(mix);

      // 3 parallel canine vocal-tract formant resonators (gives authentic "ARF/WOOF" timbre!)
      const formants = [
        { f: 520, q: 3.5, g: 1.0 },
        { f: 1180, q: 4.5, g: 0.8 },
        { f: 2350, q: 5.0, g: 0.45 },
      ];
      formants.forEach(({ f, q, g }) => {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(f * 0.88, startTime);
        bp.frequency.linearRampToValueAtTime(f * 1.12, startTime + duration * 0.25);
        bp.frequency.linearRampToValueAtTime(f * 0.8, startTime + duration);
        bp.Q.value = q;
        const fg = ctx.createGain();
        fg.gain.value = g;
        mix.connect(bp);
        bp.connect(fg);
        fg.connect(ctx.destination);
      });

      glottal.start(startTime);
      sub.start(startTime);
      breath.start(startTime, Math.random() * 0.4, duration + 0.02);
      glottal.stop(startTime + duration + 0.02);
      sub.stop(startTime + duration + 0.02);
    };

    // Punchy double pug bark: "ARF! WOOF!"
    synthSingleBark(now, 255, 0.13);
    synthSingleBark(now + 0.15, 295, 0.17);

    // Crisp icy freeze crystallization chime
    [1318.5, 1760.0, 2349.3].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + 0.18 + i * 0.045);
      gain.gain.setValueAtTime(0.08, now + 0.18 + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + i * 0.045 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + 0.18 + i * 0.045);
      osc.stop(now + 0.18 + i * 0.045 + 0.38);
    });
  }

  /**
   * Realistic soaring pop-star soprano high note with vibrato + crystalline freeze shimmer for Taylor Swift!
   */
  playHighNoteFreeze() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.72;

    // Vocal vibrato LFO (5.8 Hz natural singer vibrato)
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.8;
    lfoGain.gain.setValueAtTime(0, now);
    lfoGain.gain.linearRampToValueAtTime(14, now + 0.22);
    lfo.connect(lfoGain);

    // Rich soprano voice (glide up into sparkling high C6 = 1046.5 Hz + octave shimmer)
    const voice1 = ctx.createOscillator();
    voice1.type = 'sawtooth';
    voice1.frequency.setValueAtTime(783.99, now); // G5
    voice1.frequency.exponentialRampToValueAtTime(1046.5, now + 0.12); // C6 high note!
    lfoGain.connect(voice1.frequency);

    const voice2 = ctx.createOscillator();
    voice2.type = 'triangle';
    voice2.frequency.setValueAtTime(1567.98, now);
    voice2.frequency.exponentialRampToValueAtTime(2093.0, now + 0.12);
    lfoGain.connect(voice2.frequency);

    // Breathy vocal air
    const air = ctx.createBufferSource();
    air.buffer = this.getNoiseBuffer(ctx);
    const airGain = ctx.createGain();
    airGain.gain.value = 0.05;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.18, now + 0.08);
    env.gain.setValueAtTime(0.16, now + 0.45);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    // Soprano "Ah" vocal formant filter
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = 1350;
    formant.Q.value = 2.2;

    voice1.connect(formant);
    voice2.connect(formant);
    air.connect(airGain);
    airGain.connect(formant);
    formant.connect(env);
    env.connect(ctx.destination);

    // Pure crystalline bell overtone for the freeze magic
    const sparkle = ctx.createOscillator();
    const spGain = ctx.createGain();
    sparkle.type = 'sine';
    sparkle.frequency.setValueAtTime(2093.0, now + 0.1);
    spGain.gain.setValueAtTime(0.08, now + 0.1);
    spGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    sparkle.connect(spGain);
    spGain.connect(ctx.destination);

    lfo.start(now);
    voice1.start(now);
    voice2.start(now);
    air.start(now, 0.1, dur);
    sparkle.start(now + 0.1);

    lfo.stop(now + dur + 0.02);
    voice1.stop(now + dur + 0.02);
    voice2.stop(now + dur + 0.02);
    sparkle.stop(now + 0.67);
  }

  playPowerUp() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 783.99, 987.77, 1318.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.055);
      gain.gain.setValueAtTime(0.14, now + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.2);
    });
  }
}

CC.sound = new SoundEngine();
})(window.CrossyCrew = window.CrossyCrew || {});
