/** Every text key the Stage 2 code uses: objectives, items and barks. The tests compare this with each language file. */
import { barkTextKeys } from '../barks';
import { objectiveTextKeys } from '../objectives';

export function usedTextKeys(): string[] {
  return [...objectiveTextKeys(), ...barkTextKeys()];
}
