import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";

const reserved = new BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  reserved.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  reserved.addSubnet(address, bits, "ipv6");

export function isPublicFeedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !reserved.check(address, "ipv4");
  return family === 6 && /^[23]/.test(address) && !reserved.check(address, "ipv6");
}

/** Dial only the checked IP. TLS and the HTTP Host header retain the calendar hostname. */
export async function requestPublicCalendar(
  value: string,
  options: { headers: Record<string, string>; signal: AbortSignal },
): Promise<Response> {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Ogiltig kalenderadress");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // A named host allows TLS to verify exactly the certificate the feed owner configured.
  if (isIP(host)) throw new Error("Kalenderadressen måste använda ett domännamn");
  const records = await lookup(host, { all: true });
  options.signal.throwIfAborted();
  if (!records.length || records.some(({ address }) => !isPublicFeedAddress(address))) {
    throw new Error("Kalenderadressen måste vara publik");
  }
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: records[0].address,
        port: url.port || 443,
        servername: host,
        path: url.pathname + url.search,
        headers: { ...options.headers, Host: url.host },
        signal: options.signal,
        agent: false,
      },
      (res) => {
        const status = res.statusCode ?? 502;
        const headers = new Headers();
        for (const name of [
          "location",
          "etag",
          "last-modified",
          "content-length",
          "content-type",
        ]) {
          const v = res.headers[name];
          if (typeof v === "string") headers.set(name, v);
        }
        if (status !== 200) {
          res.destroy();
          resolve(new Response(null, { status, headers }));
          return;
        }
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        res.on("data", (chunk: Uint8Array) => {
          bytes += chunk.byteLength;
          if (bytes > 2_000_000) {
            res.destroy(new Error("Kalenderfilen är för stor"));
            return;
          }
          chunks.push(chunk);
        });
        res.once("error", reject);
        res.once("end", () => {
          const body = new Uint8Array(bytes);
          let pos = 0;
          for (const chunk of chunks) {
            body.set(chunk, pos);
            pos += chunk.byteLength;
          }
          resolve(new Response(body, { status, headers }));
        });
      },
    );
    req.once("error", reject);
    req.end();
  });
}
