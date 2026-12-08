/**
 * Distorsion de l'audio pour rendre les morceaux plus difficiles a reconnaitre.
 *
 * L'audio est diffuse uniquement par le navigateur de l'hote. On insere donc
 * un graphe Web Audio entre l'element <audio> et les haut-parleurs :
 *
 *   <audio> -> source -> [effet] -> gain general -> sortie
 *
 * Rien n'est cree tant qu'un effet n'est pas demande : quand l'option est
 * desactivee, l'element <audio> joue exactement comme avant.
 */

export type DistortionEffect =
  | 'telephone'
  | 'underwater'
  | 'saturated'
  | 'slow'
  | 'fast'
  | 'reverse'
  | 'radio'
  | 'echo'
  | 'bass-cut';

export const DISTORTION_EFFECTS: readonly DistortionEffect[] = [
  'telephone',
  'underwater',
  'saturated',
  'slow',
  'fast',
  'reverse',
  'radio',
  'echo',
  'bass-cut',
];

/** Vitesse de lecture (et donc hauteur) des effets "slow" et "fast". */
const PLAYBACK_RATES: Partial<Record<DistortionEffect, number>> = {
  slow: 0.78,
  fast: 1.3,
};

type PitchableAudio = HTMLAudioElement & {
  preservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
  mozPreservesPitch?: boolean;
};

function setPreservesPitch(audio: HTMLAudioElement, preserve: boolean) {
  const el = audio as PitchableAudio;
  el.preservesPitch = preserve;
  el.webkitPreservesPitch = preserve;
  el.mozPreservesPitch = preserve;
}

/** Courbe de saturation (plus `amount` est grand, plus le son est ecrase). */
function makeSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  return curve;
}

/** Choisit un effet au hasard, different du precedent si possible. */
export function pickRandomEffect(previous?: DistortionEffect | null): DistortionEffect {
  const candidates = DISTORTION_EFFECTS.filter((effect) => effect !== previous);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export class AudioDistortion {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private masterGain: GainNode | null = null;
  private chain: AudioNode[] = [];
  private volume = 1;
  private resumeListenersAttached = false;
  private current: DistortionEffect | null = null;
  private reverseSource: AudioBufferSourceNode | null = null;
  private reverseAbort: AbortController | null = null;
  private reverseToken = 0;

  constructor(private readonly audio: HTMLAudioElement) {}

  /** Effet actuellement applique (null si le son est propre). */
  get activeEffect(): DistortionEffect | null {
    return this.current;
  }

  /**
   * Prepare le contexte audio. A appeler dans un geste de l'utilisateur (clic)
   * pour que le navigateur autorise la lecture ensuite.
   */
  unlock(): void {
    if (this.ensureGraph()) {
      void this.resume();
    }
  }

  /**
   * Regle le volume. Une fois le graphe cree, c'est le gain general qui porte
   * le volume (l'element <audio> reste a 1) : retourne true dans ce cas, et
   * false si l'appelant doit regler `audio.volume` lui-meme.
   */
  setVolume(volume: number): boolean {
    this.volume = volume;
    if (this.masterGain) {
      this.masterGain.gain.value = volume;
      this.audio.volume = 1;
      return true;
    }
    return false;
  }

  /** Applique un effet. Retourne false si le navigateur ne peut pas le faire. */
  apply(effect: DistortionEffect): boolean {
    if (!this.ensureGraph() || !this.ctx || !this.source || !this.masterGain) {
      return false;
    }
    void this.resume();
    this.clearChain();

    const ctx = this.ctx;
    const nodes: AudioNode[] = [];

    switch (effect) {
      case 'telephone': {
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 600;
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 2600;
        const shaper = ctx.createWaveShaper();
        shaper.curve = makeSaturationCurve(6);
        // Les gains finaux ramenent chaque effet au volume du son d'origine
        // (mesure sur un vrai morceau) pour eviter les sauts de volume.
        const level = ctx.createGain();
        level.gain.value = 0.25;
        nodes.push(highpass, lowpass, shaper, level);
        break;
      }
      case 'underwater': {
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 450;
        lowpass.Q.value = 3;
        const level = ctx.createGain();
        level.gain.value = 0.9;
        nodes.push(lowpass, level);
        break;
      }
      case 'saturated': {
        const shaper = ctx.createWaveShaper();
        shaper.curve = makeSaturationCurve(90);
        shaper.oversample = '4x';
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 5000;
        const level = ctx.createGain();
        level.gain.value = 0.12;
        nodes.push(shaper, lowpass, level);
        break;
      }
      case 'slow':
      case 'fast':
        // Pas de filtre : seul le changement de vitesse deforme le morceau.
        break;
      case 'radio': {
        const bandpass = ctx.createBiquadFilter();
        bandpass.type = 'bandpass';
        bandpass.frequency.value = 1600;
        bandpass.Q.value = 2.5;
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 700;
        const shaper = ctx.createWaveShaper();
        shaper.curve = makeSaturationCurve(15);
        const level = ctx.createGain();
        level.gain.value = 0.3;
        nodes.push(bandpass, highpass, shaper, level);
        break;
      }
      case 'bass-cut': {
        const hp1 = ctx.createBiquadFilter();
        hp1.type = 'highpass';
        hp1.frequency.value = 1200;
        const hp2 = ctx.createBiquadFilter();
        hp2.type = 'highpass';
        hp2.frequency.value = 1200;
        const level = ctx.createGain();
        level.gain.value = 1.4;
        nodes.push(hp1, hp2, level);
        break;
      }
      case 'echo': {
        const dry = ctx.createGain();
        dry.gain.value = 0.7;
        const delay = ctx.createDelay(1.0);
        delay.delayTime.value = 0.28;
        const wetFilter = ctx.createBiquadFilter();
        wetFilter.type = 'lowpass';
        wetFilter.frequency.value = 2200;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.52;
        const wet = ctx.createGain();
        wet.gain.value = 0.6;

        this.source.connect(dry);
        dry.connect(this.masterGain);

        this.source.connect(delay);
        delay.connect(wetFilter);
        wetFilter.connect(wet);
        wet.connect(this.masterGain);
        wetFilter.connect(feedback);
        feedback.connect(delay);

        this.chain = [dry, delay, wetFilter, feedback, wet];
        this.current = effect;
        return true;
      }
      case 'reverse': {
        // L'element <audio> continue de tourner en silence (source deconnectee)
        // pendant qu'un AudioBufferSourceNode joue le morceau a l'envers.
        this.current = effect;
        const token = ++this.reverseToken;
        void this.startReverse(token);
        return true;
      }
    }

    // source -> noeuds de l'effet -> gain general
    let previous: AudioNode = this.source;
    for (const node of nodes) {
      previous.connect(node);
      previous = node;
    }
    previous.connect(this.masterGain);

    this.chain = nodes;
    this.current = effect;

    const rate = PLAYBACK_RATES[effect];
    if (rate !== undefined) {
      setPreservesPitch(this.audio, false);
      this.audio.playbackRate = rate;
    }
    return true;
  }

  /** Retire tout effet : le morceau est rejoue tel quel. */
  reset(): void {
    this.current = null;
    this.audio.playbackRate = 1;
    setPreservesPitch(this.audio, true);

    if (!this.ctx || !this.source || !this.masterGain) {
      return;
    }
    this.clearChain();
    this.source.connect(this.masterGain);
  }

  dispose(): void {
    this.detachResumeListeners();
    this.clearChain();
    try {
      this.source?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // deja deconnecte
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.source = null;
    this.masterGain = null;
  }

  private clearChain(): void {
    this.stopReverse();
    if (!this.source) return;
    try {
      this.source.disconnect();
    } catch {
      // rien a deconnecter
    }
    for (const node of this.chain) {
      try {
        node.disconnect();
      } catch {
        // deja deconnecte
      }
    }
    this.chain = [];
  }

  private stopReverse(): void {
    this.reverseToken++;
    if (this.reverseAbort) {
      this.reverseAbort.abort();
      this.reverseAbort = null;
    }
    if (this.reverseSource) {
      try {
        this.reverseSource.stop();
        this.reverseSource.disconnect();
      } catch {
        // deja arrete
      }
      this.reverseSource = null;
    }
  }

  private async startReverse(token: number): Promise<void> {
    // Preferer `audio.src` : `currentSrc` garde l'URL du morceau precedent
    // tant que le navigateur n'a pas fini de charger la nouvelle source.
    const src = this.audio.src || this.audio.currentSrc;
    if (!src || !this.ctx || !this.masterGain) return;

    const abort = new AbortController();
    this.reverseAbort = abort;

    try {
      const response = await fetch(src, { signal: abort.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const arrayBuffer = await response.arrayBuffer();
      if (token !== this.reverseToken || !this.ctx || !this.masterGain) return;

      const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
      if (token !== this.reverseToken || !this.ctx || !this.masterGain) return;

      for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
        audioBuffer.getChannelData(c).reverse();
      }

      const startTime = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
      const excerptWindow = 30;
      const reverseOffset = Math.max(0, audioBuffer.duration - startTime - excerptWindow);

      const bufferSource = this.ctx.createBufferSource();
      bufferSource.buffer = audioBuffer;
      bufferSource.loop = true;
      bufferSource.connect(this.masterGain);
      bufferSource.start(0, reverseOffset);

      this.reverseSource = bufferSource;
    } catch (error) {
      if (abort.signal.aborted || token !== this.reverseToken) return;
      console.warn("Lecture a l'envers indisponible, retour au son normal :", error);
      // Repli sur le son normal pour ne pas laisser la manche muette.
      if (this.source && this.masterGain) {
        this.source.connect(this.masterGain);
      }
    } finally {
      if (this.reverseAbort === abort) {
        this.reverseAbort = null;
      }
    }
  }

  /** Cree le graphe une seule fois (un element ne peut avoir qu'une source). */
  private ensureGraph(): boolean {
    if (this.ctx && this.source && this.masterGain) {
      return true;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return false;

      const ctx = new Ctor();
      const source = ctx.createMediaElementSource(this.audio);
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.volume;
      source.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.source = source;
      this.masterGain = masterGain;
      // Le volume passe desormais par le gain general.
      this.audio.volume = 1;
      this.attachResumeListeners();
      return true;
    } catch (error) {
      console.warn("Distorsion audio indisponible, lecture sans effet :", error);
      return false;
    }
  }

  private async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // le navigateur attend un geste de l'utilisateur
      }
    }
  }

  /**
   * Un contexte suspendu rend la lecture muette. Si le navigateur n'a pas
   * autorise le demarrage automatique, on reprend au prochain geste.
   */
  private attachResumeListeners(): void {
    if (this.resumeListenersAttached || typeof document === 'undefined') return;
    this.resumeListenersAttached = true;
    document.addEventListener('pointerdown', this.onUserGesture, true);
    document.addEventListener('keydown', this.onUserGesture, true);
  }

  private detachResumeListeners(): void {
    if (!this.resumeListenersAttached || typeof document === 'undefined') return;
    this.resumeListenersAttached = false;
    document.removeEventListener('pointerdown', this.onUserGesture, true);
    document.removeEventListener('keydown', this.onUserGesture, true);
  }

  private onUserGesture = (): void => {
    void this.resume();
  };
}
