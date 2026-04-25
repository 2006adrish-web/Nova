const DEFAULT_BIO = "New to Nova. Building my first cosmic feed.";
const DEFAULT_DISPLAY_NAME = "Nova User";
const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const COOKIE_NAME = "nova_token";
const DEFAULT_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
      <defs>
        <linearGradient id="g" x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" stop-color="#f5d0fe" />
          <stop offset="100%" stop-color="#9333ea" />
        </linearGradient>
      </defs>
      <rect width="240" height="240" rx="120" fill="url(#g)" />
      <circle cx="120" cy="90" r="42" fill="rgba(255,255,255,0.9)" />
      <path d="M54 200c16-36 49-54 66-54s50 18 66 54" fill="rgba(255,255,255,0.9)" />
    </svg>
  `);

module.exports = {
  COOKIE_NAME,
  DEFAULT_AVATAR,
  DEFAULT_BIO,
  DEFAULT_DISPLAY_NAME,
  STORY_TTL_MS
};
