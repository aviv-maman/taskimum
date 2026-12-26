import type { ReactElement } from "react";
import { Protected } from "@/features/auth/access";
import { Profile } from "@/features/auth/profile";

export default function ProfilePage(): ReactElement {
  return (
    <Protected path="/settings/profile">
      <Profile />
    </Protected>
  );
}
