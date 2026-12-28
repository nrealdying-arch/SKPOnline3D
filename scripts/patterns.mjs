// Rules shared by check-secrets.mjs (repo files) and check-pages.mjs (built site).
export const forbiddenFile = (path) =>
  (/(^|\/)\.env($|\.)/.test(path) && !/\.example$/.test(path)) ||
  /\.(pem|key|p12|pfx|sqlite|sqlite-(journal|wal|shm)|db)$/i.test(path);

const contentRules = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['API secret key', /\bsk[-_](ant-|live_|proj-)[A-Za-z0-9_-]{16,}/],
  ['URL with password', /\b[a-z][a-z0-9+]*:\/\/[^\s:/@"'`$]+:[^\s/@"'`$]+@[a-z0-9]/i],
  ['hardcoded secret', /\b(password|passwd|secret|api_?key|access_?token)\b["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i],
  ['personal path', /([a-z]:[\\/]+users[\\/]+|\/home\/|\/Users\/)[a-z0-9._-]+[\\/]/i],
];

export const findSecrets = (text) => contentRules.filter(([, re]) => re.test(text)).map(([name]) => name);
