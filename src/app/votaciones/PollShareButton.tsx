import { headers } from "next/headers";
import { WhatsAppShareButton } from "@/components/WhatsAppShareButton";
import { pollShareUrl } from "@/lib/votaciones/share";

/** Botón verde de WhatsApp; no aparece si la votación está en borrador o cerrada. */
export async function PollShareButton({ poll }: { poll: Parameters<typeof pollShareUrl>[0] }) {
  const origin = `https://${(await headers()).get("host")}`;
  const href = pollShareUrl(poll, origin);
  if (!href) return null;
  return (
    <div>
      <WhatsAppShareButton href={href} />
    </div>
  );
}
