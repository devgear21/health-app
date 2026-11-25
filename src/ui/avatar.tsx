import Image from "next/image";

const gradients = [
  ["#9c86ff", "#5b7cf0"], ["#ff6fb0", "#f2766b"], ["#47cfe0", "#2fb37a"], ["#ff7a59", "#f5a23d"],
  ["#ff7dbe", "#9a6bf0"], ["#6c8df5", "#22afc0"], ["#b784ff", "#ec5da4"], ["#2fb89a", "#86c33a"],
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
