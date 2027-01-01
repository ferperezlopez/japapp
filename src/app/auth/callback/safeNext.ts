// Destino después del login. `next` viene de la URL, así que lo puede armar
// cualquiera: solo se acepta una ruta de la propia app ("@otro.com" pegado al
// origin, por ejemplo, llevaría a otro sitio).
export function safeNext(next: string | null, origin: string): string {
  const home = new URL("/", origin).toString();
  if (!next?.startsWith("/")) return home;
  try {
    const url = new URL(next, origin);
    return url.origin === origin ? url.toString() : home;
  } catch {
    return home;
  }
}
