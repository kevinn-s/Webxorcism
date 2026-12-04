/**
 * The WordPress database as the intruder left it (Stage 1 steps 14 to 16, Stage 2 recovery). One story file feeds
 * the Terminal's `mysql` and the checks, so the rows cannot drift from `access.log`:
 * the rogue admin registers before the rogue login (02:57:31) and the front page is saved at the `post.php`
 * request (03:00:55); the `options.php` save at 03:02:18 breaks the permalinks, which is why most pages 404.
 *
 * Times are +0700 wall clock, as WordPress stores `post_modified`; the `_gmt` columns are seven hours earlier.
 * Importing the clean dump from the 12 Nov backup restores the original rows and removes the rogue admin.
 */
import { at } from './time.js';

export const WP_PREFIX = 'wp_';
export const WP_TABLES = Object.freeze([
  'wp_commentmeta',
  'wp_comments',
  'wp_links',
  'wp_options',
  'wp_postmeta',
  'wp_posts',
  'wp_term_relationships',
  'wp_term_taxonomy',
  'wp_termmeta',
  'wp_terms',
  'wp_usermeta',
  'wp_users',
]);

/** The login the attacker created. It has no `user-new.php` request in the log. */
export const ROGUE_WP_LOGIN = 'wp_support';
export const ROGUE_REGISTERED = '2003-11-21 02:56:09';
/** The page the rogue admin saved, and when (the `POST /wp-admin/post.php` line in access.log). */
export const EDITED_POST_ID = 2;
export const EDITED_POST_MODIFIED = '2003-11-21 03:00:55';
export const OPTIONS_SAVED = '2003-11-21 03:02:18';

const gmt = (wall) => {
  const d = new Date(at(wall));
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
};

const CLEAN_FRONT = 'Seraweb builds and runs web systems for building firms. Browse our services, read the blog or get in touch.';
const INJECTED_FRONT = 'YOU LEFT THE DOOR OPEN. THERE IS NO PAGE FOR YOU HERE. THERE ARE MORE OF ME NOW.';

const USERS = [
  { ID: 1, user_login: 'admin', user_pass: '$P$BqkQ3Zr0H1mJf8sD2uVxYt7cKa9Lw1/', user_nicename: 'admin', user_email: 'webmaster@serasoft.local', user_registered: '2003-02-14 09:12:40', user_status: 0, display_name: 'admin' },
  { ID: 2, user_login: ROGUE_WP_LOGIN, user_pass: '$P$B8vLw0pTq2NzXc5eRu1HbGm4Jd7Ys3.', user_nicename: 'wp-support', user_email: 'support@mail-relay.invalid', user_registered: ROGUE_REGISTERED, user_status: 0, display_name: ROGUE_WP_LOGIN },
];

const PAGE_DATES = '2003-10-27 10:00:00';
const post = (ID, post_title, post_type, post_name, post_date, post_content, extra = {}) => ({
  ID,
  post_author: 1,
  post_date,
  post_content,
  post_title,
  post_status: 'publish',
  post_name,
  post_modified: post_date,
  post_modified_gmt: gmt(post_date),
  post_type,
  ...extra,
});
const CLEAN_POSTS = [
  post(1, 'Welcome to our new website', 'post', 'welcome-to-our-new-website', '2003-11-03 09:30:00', 'Our new site is live. Projects, services and news are all in one place now.'),
  post(2, 'Home', 'page', 'home', '2003-02-14 09:20:00', CLEAN_FRONT),
  post(3, 'About Us', 'page', 'about-us', PAGE_DATES, 'Who we are and how we work.'),
  post(4, 'Services', 'page', 'services', PAGE_DATES, 'Design, build and maintenance for commercial sites.'),
  post(5, 'Blog', 'page', 'blog', PAGE_DATES, ''),
  post(6, 'Contact', 'page', 'contact', PAGE_DATES, 'Write to us or call the office.'),
  post(7, 'Careers', 'page', 'careers', PAGE_DATES, 'Open roles at the firm.'),
  post(8, 'Team', 'page', 'team', PAGE_DATES, 'The people behind the projects.'),
  post(9, 'Server maintenance notice', 'post', 'server-maintenance-notice', '2003-10-20 16:45:00', 'The server will be down for an hour on Sunday for maintenance.'),
];

const CLEAN_OPTIONS = [
  { option_id: 1, option_name: 'siteurl', option_value: 'http://www.serasoft.local', autoload: 'yes' },
  { option_id: 2, option_name: 'home', option_value: 'http://www.serasoft.local', autoload: 'yes' },
  { option_id: 3, option_name: 'blogname', option_value: 'Seraweb', autoload: 'yes' },
  { option_id: 4, option_name: 'blogdescription', option_value: 'Web systems for building firms', autoload: 'yes' },
  { option_id: 5, option_name: 'admin_email', option_value: 'webmaster@serasoft.local', autoload: 'yes' },
  { option_id: 6, option_name: 'permalink_structure', option_value: '/%year%/%monthnum%/%postname%/', autoload: 'yes' },
  { option_id: 7, option_name: 'show_on_front', option_value: 'page', autoload: 'yes' },
  { option_id: 8, option_name: 'page_on_front', option_value: '2', autoload: 'yes' },
  { option_id: 9, option_name: 'active_plugins', option_value: 'a:2:{i:0;s:21:"jsmol2wp/jsmol2wp.php";i:1;s:9:"hello.php";}', autoload: 'yes' },
];

/** The tables as they are now: after the attack, or after the clean dump has been imported. */
export function wordpressRows(restored) {
  if (restored) return { wp_users: USERS.filter((u) => u.user_login !== ROGUE_WP_LOGIN), wp_posts: CLEAN_POSTS, wp_options: CLEAN_OPTIONS };
  return {
    wp_users: USERS,
    wp_posts: CLEAN_POSTS.map((p) =>
      p.ID === EDITED_POST_ID ? { ...p, post_content: INJECTED_FRONT, post_modified: EDITED_POST_MODIFIED, post_modified_gmt: gmt(EDITED_POST_MODIFIED) } : p,
    ),
    wp_options: CLEAN_OPTIONS.map((o) =>
      o.option_name === 'permalink_structure'
        ? { ...o, option_value: '' }
        : o.option_name === 'blogdescription'
          ? { ...o, option_value: 'THERE ARE MORE OF ME' }
          : o,
    ),
  };
}

/** Column order of each table, as `SELECT *` shows it. */
export const WP_COLUMNS = Object.freeze({
  wp_users: ['ID', 'user_login', 'user_pass', 'user_nicename', 'user_email', 'user_registered', 'user_status', 'display_name'],
  wp_posts: ['ID', 'post_author', 'post_date', 'post_content', 'post_title', 'post_status', 'post_name', 'post_modified', 'post_modified_gmt', 'post_type'],
  wp_options: ['option_id', 'option_name', 'option_value', 'autoload'],
});
