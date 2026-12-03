/**
 * Plot step 13 ("disable the website features that rely on the jsmol2wp plugin"), as a pure function of the web
 * root's files. The step is done when the plugin is gone and nothing calls it: the gallery template's shortcode has
 * been taken out. While the plugin is gone and the template still calls it, the feature is broken.
 *
 * The author's construction site (`website.ts`) is what the Browser shows; this module only reads the web root that
 * the Terminal works on, so the step can be checked by the objectives later.
 */
import { GALLERY_TEMPLATE, PLUGIN_DIR } from './webroot';

export interface SiteInput {
  exists(posixPath: string): boolean;
  read(posixPath: string): string | null;
}

export interface SiteStatus {
  readonly pluginInstalled: boolean;
  readonly templateCallsPlugin: boolean;
  /** The plugin is gone and the template still calls it. */
  readonly featuresBroken: boolean;
  /** Step 13 is done: nothing on the site depends on the plugin any more. */
  readonly featuresDisabled: boolean;
}

export function siteStatus(input: SiteInput): SiteStatus {
  const pluginInstalled = input.exists(PLUGIN_DIR);
  const template = input.read(GALLERY_TEMPLATE) ?? '';
  const templateCallsPlugin = /\[jsmol\b|jsmol_viewer\s*\(/.test(template);
  return {
    pluginInstalled,
    templateCallsPlugin,
    featuresBroken: !pluginInstalled && templateCallsPlugin,
    featuresDisabled: !pluginInstalled && !templateCallsPlugin,
  };
}
