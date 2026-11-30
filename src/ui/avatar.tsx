import Image from "next/image";

const gradients = [
  ["#c98450", "#5e3824"], ["#8f9aa8", "#3b424c"], ["#b9a27c", "#5a4a33"], ["#7e9a86", "#33463a"],
  ["#b07a68", "#4e302a"], ["#8a8fb5", "#373a55"], ["#a8916f", "#4a3b2a"], ["#6f9497", "#2c3f42"],
] as const;

function toneFor(id: string): readonly [string, string] {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return gradients[hash % gradients.length];
}

const initials = (alias: string) => alias.split(/\s+/).filter(Boolean).map((word) => word[0]).join("").slice(0, 2).toUpperCase() || alias.slice(0, 2).toUpperCase();

/** A participant's photo, or their initials on a colour that stays the same for them everywhere. */
export function Avatar({ participantId, alias, hasPhoto, size = 40, revision }: { participantId: string; alias: string; hasPhoto: boolean; size?: number; revision?: number }) {
  const [from, to] = toneFor(participantId);
  return <span className="avatar" style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36), background: `linear-gradient(135deg, ${from}, ${to})` }} aria-hidden="true">
    {hasPhoto ? <Image src={`/api/participants/${participantId}/photo${revision ? `?v=${revision}` : ""}`} alt="" width={size} height={size} unoptimized /> : initials(alias)}
  </span>;
}
