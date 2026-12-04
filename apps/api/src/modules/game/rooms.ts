/** Room Socket.IO de tous les participants d'une partie. */
export const gameRoom = (code: string) => `game:${code}`;

/** Room du seul maitre : seul client a diffuser l'audio, donc seul a precharger. */
export const masterRoom = (code: string) => `master:${code}`;
