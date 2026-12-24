import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';
import SettingsSection from './SettingsSection';
import StaffTab from './StaffTab';
import RolesTab from './RolesTab';
import ChangePassword from '../../components/ChangePassword';   // A402
import SignInSecurity from '../../components/SignInSecurity';
import EmailAlertsSection from '../../components/EmailAlertsSection';   // A627 W3
import { usePermissions } from '../../context/PermissionsContext';   // A550
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { SETTINGS_SECTIONS_WORDS } from '@zaptill/core/words/office/settings/sections';

// Settings › Users and access (register A133).
// Consolidates the staff/roles half of the old Staff Management page.

interface Branch { id: string; name: string; is_main: boolean; }

export default function UsersAccessPage() {
  usePageLanguage();
  const w = useWords(SETTINGS_SECTIONS_WORDS);
  const TABS = [
    { to: 'staff', label: w('staffMembers') },
    { to: 'roles', label: w('rolesPermissions') },
    { to: 'security', label: w('mySignIn') },   // A391: the owner's sign-in code
  ];
  const [branches, setBranches] = useState<Branch[]>([]);

  useEffect(() => {
    api.get<Branch[]>('/api/branches')
      .then(data => setBranches(data ?? []))
      .catch(() => {});
  }, []);

  return <SettingsSection title={w('usersAccess')} tabs={TABS} context={{ branches }} />;
}

// Child route wrappers — kept here so the section owns its data (branches).
export function StaffMembersRoute() {
  const { branches } = useOutletContext<{ branches: Branch[] }>();
  // A550: resetting a sign-in code is the owner's; a partner manages staff by their keys. A608 part 3 (owner, 2026-10-29,
  // "yes to all"): web dashboard access is given by the owner AND by a partner who edits staff (the cloud keeps them to
  // people within their keys and branches, never a General Manager); adding a Partner stays the owner's.
  const { isOwner, isPartner, can } = usePermissions();
  return (
    <div className="p-4 sm:p-6">
      <StaffTab branches={branches} canResetSignIn={isOwner} webAccess={isOwner || (isPartner && can('staff.edit'))} partners={isOwner}
        canEdit={can('staff.edit')} can={can} />   {/* A595 */}
    </div>
  );
}

export function RolesRoute() {
  return (
    <div className="p-4 sm:p-6">
      <RolesTab />
    </div>
  );
}

// A391: the owner's own sign-in code — email or an authenticator app.
export function SignInSecurityRoute() {
  const w = useWords(SETTINGS_SECTIONS_WORDS);
  return (
    <div className="p-4 sm:p-6 space-y-8">
      <SignInSecurity />
      {/* A402: the owner's password */}
      <ChangePassword />
      {/* A627 W3: the signed-in person's own email alerts — turn off the mails you don't want (affects only you). */}
      <div data-testid="my-email-alerts">
        <h3 className="text-white font-semibold">{w('myEmailAlerts')}</h3>
        <p className="text-gray-500 text-sm mt-0.5 mb-3">{w('myEmailAlertsNote')}</p>
        <EmailAlertsSection path="/api/staff/me/notification-prefs" />
      </div>
    </div>
  );
}
