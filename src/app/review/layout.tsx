import { AppBar } from "@/ui/app-bar";

/** Reviewer screens carry the same bar as the rest of the app, so there is always a way back. */
export default function ReviewLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <><AppBar />{children}</>;
}
