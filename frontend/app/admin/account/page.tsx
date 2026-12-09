"use client";

import { PageHeader } from "@/components/app/page-header";
import { SkeletonRows } from "@/components/app/query-state";
import { NotificationPreferences, PasswordForm, ProfileForm } from "@/components/account/profile-forms";
import { TwoFactorCard } from "@/components/account/two-factor";
import { useAuth } from "@/lib/auth";

export default function AccountPage() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Your account" description="Profile, password, two-factor authentication and notifications." />
      {!user ? (
        <SkeletonRows rows={6} />
      ) : (
        <div className="space-y-6">
          <ProfileForm key={user.id} user={user} />
          <PasswordForm />
          <TwoFactorCard user={user} />
          <NotificationPreferences />
        </div>
      )}
    </div>
  );
}
