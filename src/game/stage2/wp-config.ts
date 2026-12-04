/**
 * Item rc-5: the site's secret keys and the database password in `wp-config.php` all differ from the ones the
 * intruder read (the backup's file carries the old ones). A pure check over the file text.
 */
const SECRETS = ['DB_PASSWORD', 'AUTH_KEY', 'SECURE_AUTH_KEY', 'LOGGED_IN_KEY', 'NONCE_KEY', 'AUTH_SALT', 'SECURE_AUTH_SALT', 'LOGGED_IN_SALT', 'NONCE_SALT'] as const;

/** The value of `define( 'NAME', 'value' );`, or null when the line is missing or malformed. */
export function configValue(text: string, name: string): string | null {
  const m = new RegExp(`define\\(\\s*['"]${name}['"]\\s*,\\s*(['"])(.*?)\\1\\s*\\)`).exec(text);
  return m ? m[2]! : null;
}

export function secretsRotated(current: string | null, original: string): boolean {
  if (current === null) return false;
  const seen = new Set<string>();
  for (const name of SECRETS) {
    const now = configValue(current, name);
    const before = configValue(original, name);
    // A key that was removed or emptied has not been replaced; one that equals the old value has not changed.
    if (!now || now === before || seen.has(now)) return false;
    seen.add(now);
  }
  return true;
}
