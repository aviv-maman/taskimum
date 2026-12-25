import { Protected } from "@/features/auth/access";
import { Profile } from "@/features/auth/account";

export default function ProfilePage() {
  return (
    <Protected path="/settings/profile">
      <Profile />
    </Protected>
  );
}
