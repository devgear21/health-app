import { headers } from "next/headers";

import { auth } from "@/server/auth/auth";
import { adminSectionsForUser } from "@/server/services/admin-sections";
import { AdminSectionNav } from "@/ui/admin-section-nav";
import { AppBar } from "@/ui/app-bar";

/** Every reviewer screen sits under You: the bar links back there, and the strip reaches every section the user's roles allow. */
export default async function ReviewLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth.api.getSession({ headers: await headers() });
  const sections = session ? await adminSectionsForUser(session.user.id) : [];
  return <><AppBar active="you" parent={{ href: "/profile/settings", label: "You" }} /><AdminSectionNav sections={sections} />{children}</>;
}
