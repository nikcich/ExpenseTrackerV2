import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { BehaviorSubject } from "rxjs";
import type { ExpenseTrackerService } from "./ExpenseTrackerService";
import { TauriService } from "./TauriService";
import { MockService } from "./MockService";
import { activeProfileId$, refreshProfiles } from "@/store/ProfileStore";

let defaultServiceFactory: () => ExpenseTrackerService = () => new TauriService();
export const setDefaultServiceFactory = (factory: () => ExpenseTrackerService) => {
  defaultServiceFactory = factory;
};

export const mockMode$ = new BehaviorSubject<boolean>(false);
export const setMockMode = (enabled: boolean) => mockMode$.next(enabled);

export const activeService$ = new BehaviorSubject<ExpenseTrackerService | null>(
  null,
);

export const getActiveService = () => activeService$.getValue();

const ExpenseTrackerServiceContext = createContext<ExpenseTrackerService | null>(
  null,
);

export const useExpenseTrackerService = (): ExpenseTrackerService => {
  const service = useContext(ExpenseTrackerServiceContext);
  if (!service) {
    throw new Error(
      "useExpenseTrackerService must be used within an ExpenseTrackerServiceProvider",
    );
  }
  return service;
};

export const ExpenseTrackerServiceProvider = ({
  children,
  service,
  mockService,
}: {
  children: ReactNode;
  service?: ExpenseTrackerService;
  mockService?: ExpenseTrackerService;
}) => {
  const base = useMemo<ExpenseTrackerService>(
    () => service ?? defaultServiceFactory(),
    [service],
  );

  const [mock, setMock] = useState<ExpenseTrackerService | null>(() =>
    mockMode$.getValue() ? (mockService ?? new MockService()) : null,
  );
  const [profileId, setProfileId] = useState<string | null>(() => activeProfileId$.getValue());

  useEffect(() => {
    const subscription = mockMode$.subscribe((enabled) => {
      setMock(enabled ? (mockService ?? new MockService()) : null);
    });
    return () => subscription.unsubscribe();
  }, [mockService]);

  useEffect(() => {
    const subscription = activeProfileId$.subscribe(setProfileId);
    return () => subscription.unsubscribe();
  }, []);

  const active = useMemo<ExpenseTrackerService>(
    () => mock ?? (base.withProfile ? base.withProfile(profileId) : base),
    [mock, base, profileId],
  );

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (!cancelled) void refreshProfiles(mock ?? base, { adoptActive: !mock });
    };
    load();
    const unsubscribe = (mock ?? base).onStoreChanged((key) => {
      if (key === "profiles") load();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [base, mock]);

  useEffect(() => {
    activeService$.next(active);
    return () => activeService$.next(null);
  }, [active]);

  return (
    <ExpenseTrackerServiceContext.Provider value={active}>
      {children}
    </ExpenseTrackerServiceContext.Provider>
  );
};