import { useEffect, useState } from "react";
import { BehaviorSubject } from "rxjs";
import type { ExpenseTrackerService, Profile } from "@/services/ExpenseTrackerService";

const STORAGE_KEY = "expense-tracker:active-profile";

const readStoredProfileId = (): string | null => {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const storeProfileId = (id: string | null) => {
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage can be unavailable */
  }
};

export const profiles$ = new BehaviorSubject<Profile[]>([]);
export const activeProfileId$ = new BehaviorSubject<string | null>(readStoredProfileId());

const resets: Array<() => void> = [];

export const registerProfileReset = (reset: () => void) => {
  resets.push(reset);
};

export const setActiveProfile = (id: string) => {
  if (id === activeProfileId$.getValue()) return;
  resets.forEach((reset) => reset());
  storeProfileId(id);
  activeProfileId$.next(id);
};

export async function refreshProfiles(
  service: ExpenseTrackerService,
  options: { adoptActive?: boolean } = {},
): Promise<void> {
  const { adoptActive = true } = options;
  let res;
  try {
    res = await service.listProfiles();
  } catch {
    return;
  }
  if (res.status >= 400 || !res.message) return;
  const list = res.message.profiles;
  profiles$.next(list);
  if (!adoptActive) return;

  const active = activeProfileId$.getValue();
  if (!active || !list.some((p) => p.id === active)) {
    const fallback = list[0]?.id ?? null;
    if (fallback !== active) resets.forEach((reset) => reset());
    storeProfileId(fallback);
    activeProfileId$.next(fallback);
  }
}

function useSubject<T>(subject: BehaviorSubject<T>): T {
  const [value, setValue] = useState(subject.getValue());
  useEffect(() => {
    const sub = subject.subscribe(setValue);
    return () => sub.unsubscribe();
  }, [subject]);
  return value;
}

export const useProfiles = () => useSubject(profiles$);
export const useActiveProfileId = () => useSubject(activeProfileId$);

export const useActiveProfile = (): Profile | undefined => {
  const profiles = useProfiles();
  const id = useActiveProfileId();
  return profiles.find((p) => p.id === id) ?? profiles[0];
};
