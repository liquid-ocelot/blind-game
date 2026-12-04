/**
 * Attend qu'un element <audio> soit pret a jouer sans coupure depuis sa
 * position courante (metadonnees chargees, saut effectue, assez de donnees
 * en tampon). Le navigateur charge alors uniquement l'extrait autour de la
 * position demandee, par requetes HTTP Range : pas besoin de telecharger
 * tout le fichier.
 *
 * Retourne `false` si le chargement echoue ou depasse `timeoutMs`.
 */
const HAVE_FUTURE_DATA = 3;

export function waitUntilPlayable(
  audio: HTMLAudioElement,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;

    const events = ['canplay', 'canplaythrough', 'seeked', 'loadeddata'] as const;

    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const event of events) {
        audio.removeEventListener(event, check);
      }
      audio.removeEventListener('error', onError);
      resolve(ready);
    };

    const check = () => {
      if (!audio.seeking && audio.readyState >= HAVE_FUTURE_DATA) {
        finish(true);
      }
    };
    const onError = () => finish(false);
    const timer = setTimeout(() => finish(false), timeoutMs);

    for (const event of events) {
      audio.addEventListener(event, check);
    }
    audio.addEventListener('error', onError);
    check();
  });
}
