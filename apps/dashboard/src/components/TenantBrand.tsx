/**
 * TenantBrand — A378: the client's logo and name at the top of a sign-in page on their own address, and the page shown
 * on an address no business has. See lib/tenant.ts.
 */
import type { TenantInfo } from '../lib/tenant';
import { cleanRootDomain } from '@zaptill/core/tenantHost';
import type { BusinessNameLine } from '@zaptill/core/languages';

/** The client's logo (when they have one) and name, with a small "on SwiftPOS" under it. `fit` (the POS sign-in): the
 *  logo shrinks with the screen's height so the keypad below stays on screen. */
export function TenantBrand({ tenant, fit = false, nameLines }: { tenant: TenantInfo; fit?: boolean;
  /** Owner, 2026-12-21: the business's names in the owner's order (empty = the logo carries the name). Absent = the
   *  cloud's order for this address (tenant.names), else the English name alone. */
  nameLines?: BusinessNameLine[] }) {
  const lines = nameLines ?? tenant.names ?? [{ text: tenant.name, lang: 'en', dir: 'ltr' as const, english: true }];
  return (
    <div className={`flex flex-col items-center ${fit ? 'gap-1' : 'gap-2'}`} data-testid="tenant-brand">
      {tenant.logo && (
        <img src={tenant.logo} alt={tenant.name}
             style={fit ? { maxHeight: 'clamp(36px, 8vh, 80px)' } : undefined}
             className="max-h-20 max-w-[220px] object-contain rounded-lg bg-white/5 p-1" />
      )}
      {lines.map((n) => (
        <span key={n.english ? 'en' : 'second'} data-testid={n.english ? 'tenant-name' : 'tenant-name-second'}
              dir={n.dir} lang={n.lang}
              className={`text-xl font-bold text-white text-center leading-tight ${n.english ? 'tracking-tight' : ''}`}
              style={tenant.accent ? { color: tenant.accent } : undefined}>
          {n.text}
        </span>
      ))}
      <span className="text-[11px] text-gray-500">on ZapTill</span>
    </div>
  );
}

/** The main sign-in (app.<root>/login); the current site's /login when no root is configured. */
function mainSignInUrl(): string {
  const root = cleanRootDomain(import.meta.env.VITE_TENANT_ROOT_DOMAIN);
  return root ? `https://app.${root}/login` : '/login';
}

/** An address no business has — no sign-in form (it could not sign anyone in). */
export function UnknownTenantAddress({ subdomain }: { subdomain: string }) {
  return (
    <div data-theme-lock="dark" className="min-h-screen bg-[#080c14] flex items-center justify-center px-4"
         data-testid="tenant-unknown">
      <div className="w-full max-w-sm bg-[#0d1424] border border-[#1e293b] rounded-2xl p-8 text-center space-y-3">
        <div className="text-4xl">🔎</div>
        <h2 className="text-white font-bold text-lg">This address is not set up</h2>
        <p className="text-gray-400 text-sm">
          No ZapTill business uses <span className="text-white font-medium">{subdomain}</span>. Check the address with
          your manager, or contact ZapTill.
        </p>
        {/* A386: never a dead end — the main sign-in works for every business. */}
        <a href={mainSignInUrl()} data-testid="tenant-unknown-main"
           className="inline-block mt-2 px-4 py-2 rounded-xl bg-swift-strong hover:bg-swift-deep text-white text-sm font-medium">
          Go to ZapTill sign-in
        </a>
      </div>
    </div>
  );
}
