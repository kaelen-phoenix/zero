/** The only addresses a machine of the factory may announce for its panel, or be asked at: http(s) on a private network. */
export const PRIVATE_URL_HELP =
  "tiene que ser una dirección privada http o https, sin usuario, ruta ni nada después del puerto (por ejemplo http://pc-vieja.mi-red.ts.net:4848): una IP de red privada o de Tailscale, un nombre sin puntos, o uno que termine en .ts.net, .local o .internal";

const MAX_URL = 300;
const LABEL = "[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?";
const PRIVATE_NAME = new RegExp(`^${LABEL}(?:(?:\\.${LABEL})*\\.(?:ts\\.net|local|internal))?$`);

/** 10/8, 172.16/12, 192.168/16 and 100.64/10 (Tailscale's). Never loopback or link-local, where cloud metadata lives. */
function privateIpv4(host: string): boolean {
  const [a, b] = host.split(".").map(Number) as [number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Whether this is such an address. The host is judged as `URL` reads it, so 127.0.0.1 written as a number is still loopback. */
export function isPrivateUrl(value: unknown): value is string {
  // On the text: `URL` hides an empty query, an empty user or a lone slash.
  if (typeof value !== "string" || value.length > MAX_URL || !/^https?:\/\/[^\s/\\?#@]+$/i.test(value)) return false;
  let host: string;
  try {
    host = new URL(value).hostname;
  } catch {
    return false;
  }
  if (host.startsWith("[")) return /^\[f[cd][0-9a-f]{2}:/.test(host);
  if (/^\d+(?:\.\d+){3}$/.test(host)) return privateIpv4(host);
  // Without dots, but no other machine is there.
  return host !== "localhost" && PRIVATE_NAME.test(host);
}
