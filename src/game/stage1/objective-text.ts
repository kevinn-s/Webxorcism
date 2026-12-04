/**
 * The words of the Stage 1 objectives: the string table and the story values its placeholders take. The HUD merges
 * this table into the Stage 2 one (`stage2/hud-start.ts`), so one narrator speaks both stages.
 */
import objectives from './text/objectives.json';
import { NETWORK, PHASE_NAMES, SITE } from '../stage2/story';
import { BACKDOOR, GALLERY_TEMPLATE, PLUGIN_DIR, PLUGIN_FILE, WEB_ROOT, WEBSHELL_RECENT, WEBSHELL_STOMPED } from './webroot';

export const STAGE1_OBJECTIVE_TEXT: Readonly<Record<string, string>> = objectives;

export function stage1ObjectiveParams(): Record<string, string> {
  return {
    siteUrl: SITE,
    attackerIp: NETWORK.attackerIp,
    rogueIp: NETWORK.rogueAdminIp,
    webRoot: WEB_ROOT,
    pluginFile: PLUGIN_FILE,
    pluginDir: PLUGIN_DIR,
    pluginsDir: PLUGIN_DIR.slice(0, PLUGIN_DIR.lastIndexOf('/')),
    backdoorFile: BACKDOOR,
    themesDir: `${WEB_ROOT}/wp-content/themes`,
    galleryTemplate: GALLERY_TEMPLATE,
    dbName: PHASE_NAMES.dbName,
    webshell1: WEBSHELL_RECENT,
    webshell2: WEBSHELL_STOMPED,
  };
}
