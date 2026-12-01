/**
 * SeraOS identity strings used by the shell. The project-wide brand seam (src/brand/) is deferred work;
 * until it lands the Terminal keeps its own copy so the app stays self-contained like the other apps.
 */
export const BRAND = Object.freeze({
  user: 'op',
  hostname: 'sera-ws01',
  os: 'SeraOS',
  arch: 'i586',
  home: '/home/op',
  shell: '/bin/bash',
});

/** `uname -a` line. */
export const UNAME_ALL = `${BRAND.os} ${BRAND.hostname} ${BRAND.arch} ${BRAND.os}`;
