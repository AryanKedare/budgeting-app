import type { Session } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type PropsWithChildren } from 'react';

import { errorMessage } from '@/lib/errors';
import { listHouseholds, type HouseholdWithRole } from '@/lib/households';
import { finishedRecovery, startSession, watchSession, type Ended } from '@/lib/sign-out';
import { supabase } from '@/lib/supabase';

type SessionState = {
  session: Session | null;
  loading: boolean;
  /** Every household the person belongs to; undefined until first loaded. */
  households?: HouseholdWithRole[];
  householdsError?: string;
  reloadHouseholds: () => Promise<void>;
  /** They came from a "forgot password" email, and have yet to choose a new one. */
  recovering: boolean;
  finishRecovery: () => void;
  /** Why the website starts at the sign-in page, if there is something to say. */
  ended?: Ended;
};

const SessionContext = createContext<SessionState | null>(null);

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
  const [ended, setEnded] = useState<Ended>();
  // Kept with its owner, so a list never shows for a different person.
  const [list, setList] = useState<{ userId: string; households?: HouseholdWithRole[]; error?: string }>();
  const userId = session?.user.id;

  useEffect(() => {
    let stop = () => {};
    let gone = false;
    void startSession()
      .catch(() => ({ recovering: false, ended: undefined }))
      .then((start) => {
        if (gone) return;
        setRecovering(start.recovering);
        setEnded(start.ended);
        // Fires once straight away with the stored session, then on every change.
        const { data } = supabase.auth.onAuthStateChange((_event, next) => {
          setSession(next);
          setLoading(false);
        });
        stop = () => data.subscription.unsubscribe();
      });
    return () => {
      gone = true;
      stop();
    };
  }, []);

  useEffect(() => (userId ? watchSession() : undefined), [userId]);

  const reloadHouseholds = useCallback(async () => {
    if (!userId) return;
    try {
      const households = await listHouseholds();
      setList({ userId, households });
    } catch (e) {
      const error = errorMessage(e);
      setList((old) => ({ userId, households: old?.userId === userId ? old.households : undefined, error }));
    }
  }, [userId]);

  // Load as soon as somebody signs in. Screens also reload when they come into
  // view, but that does not fire when signing in swaps the available screens.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes only after the request finishes
    void reloadHouseholds();
  }, [reloadHouseholds]);

  const own = list && list.userId === userId ? list : undefined;

  return (
    <SessionContext.Provider
      value={{
        session,
        loading,
        households: own?.households,
        householdsError: own?.error,
        reloadHouseholds,
        recovering: recovering && Boolean(session),
        finishRecovery: () => {
          finishedRecovery();
          setRecovering(false);
        },
        ended,
      }}>
      {children}
    </SessionContext.Provider>
  );
}
