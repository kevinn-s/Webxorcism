/** Every text key the Stage 2 code uses: objectives, items, barks and the HUD. The tests compare this with each language file. */
import { barkTextKeys } from '../barks';
import { objectiveTextKeys } from '../objectives';
import { HUD_TEXT_KEYS } from './keys';

export function usedTextKeys(): string[] {
  return [...objectiveTextKeys(), ...barkTextKeys(), ...Object.values(HUD_TEXT_KEYS)];
}
