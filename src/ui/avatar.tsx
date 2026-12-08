import Image from "next/image";

const toneCount = 8;

function toneFor(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % toneCount;
}

const initials = (alias: string) => alias.split(/\s+/).filter(Boolean).map((word) => word[0]).join("").slice(0, 2).toUpperCase() || alias.slice(0, 2).toUpperCase();

/**
 * A participant's photo, or their initials on a soft tint that stays the same for them everywhere (the tints follow
 * the theme; see --avatar-0…7 in globals.css). `me` marks the viewer's own avatar, which is always the yellow accent.
 */
export function Avatar({ participantId, alias, hasPhoto, size = 40, revision, me = false }: { participantId: string; alias: string; hasPhoto: boolean; size?: number; revision?: number; me?: boolean }) {
  return <span className={`avatar${me ? " is-me" : ` tone-${toneFor(participantId)}`}`} style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36) }} aria-hidden="true">
    {hasPhoto ? <Image src={`/api/participants/${participantId}/photo${revision ? `?v=${revision}` : ""}`} alt="" width={size} height={size} unoptimized /> : initials(alias)}
  </span>;
}
