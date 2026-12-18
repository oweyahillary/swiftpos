/**
 * BusinessContext — loads the current owner's business record.
 *
 * Fix: gates on `session` (not `user`) so the fetch only fires once
 * the Supabase session is confirmed. Using `user` caused a race where
 * the context fetched with no token, got null, and stayed stale until
 * the next render cycle triggered another attempt.
 */

import {
  createContext, useContext, useEffect, useState, useCallback, type ReactNode,
} from 'react';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';
import type { Business } from '../types';

interface BusinessContextType {
  business: Business | null;
  loading:  boolean;
  refresh:  () => void;
}

const BusinessContext = createContext<BusinessContextType | null>(null);

export function BusinessProvider({ children }: { children: ReactNode }) {
  const { session, authed } = useAuth();
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading]   = useState(true);
  const [tick, setTick]         = useState(0);

  useEffect(() => {
    // ── Auth gate: fetch whenever we are signed in — `authed` is a Supabase session OR a
    //    stored ZapTill token (owner or POS; api.ts picks the right one via accessKey()).
    //    Gating on the Supabase `session` alone blanked the business/brand after ~24 hrs on
    //    mobile when that session lapsed though the ZapTill token was still live.
    if (!authed) {
      setBusiness(null);
      setLoading(false);
      return;
    }

    let live = true;
    setLoading(true);
    api.get<Business>('/api/business')
      .then(data  => { if (live) setBusiness(data); })
      .catch(()   => { if (live) setBusiness(null); })
      .finally(() => { if (live) setLoading(false); });

    return () => { live = false; };
  // user.id so a different user on the same device re-fetches; authed for sign-in/out.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, session?.user?.id, tick]);

  const refresh = useCallback(() => setTick(t => t + 1), []);

  return (
    <BusinessContext.Provider value={{ business, loading, refresh }}>
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  const ctx = useContext(BusinessContext);
  if (!ctx) throw new Error('useBusiness must be used within BusinessProvider');
  return ctx;
}
