export function supportLink(value: string | undefined) {
  if (!value || /[\s\x00-\x1f]/.test(value)) return;
  if (/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value)) return "mailto:" + value;
  const url = URL.parse(value);
  if (url?.protocol === "https:" && !url.username && !url.password) return url.href;
}
