/** Les seules adresses où l'on accepte de parler en clair : celles de cet ordinateur. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocal(url: URL): boolean {
  return LOCAL_HOSTS.has(url.hostname);
}
