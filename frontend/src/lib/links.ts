/** People paste «linkedin.com/in/ana»: the part they leave out is completed for them. Any other scheme stays, to be refused. */
export function withHttps(value: string): string {
  const text = value.trim();
  const bare = text.replace(/^\/+/, "");
  return /^[^\s/:]+\.[^\s/:]+(\/|$)/.test(bare) ? `https://${bare}` : text;
}
