import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import cx from "classnames";
import { LuCheck, LuChevronRight, LuEllipsis, LuSettings, LuSettings2 } from "react-icons/lu";
import { ProfileAvatar } from "@/components/ProfileSwitcher/ProfileSwitcher";
import { setActiveProfile, useActiveProfile, useProfiles } from "@/store/ProfileStore";
import { openSettings } from "@/store/SettingsNavStore";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { useVisibleNavSections } from "@/hooks/useVisibleNav";
import { ALL_NAV_ITEMS, MOBILE_TAB_PAGES, NAV_FOOTER_ITEMS, isActivePage, type NavItem } from "@/types/nav";
import styles from "./MobileTabBar.module.scss";

const TAB_ITEMS = MOBILE_TAB_PAGES.map((page) => ALL_NAV_ITEMS.find((item) => item.page === page)).filter(
  (item): item is NavItem => !!item,
);

export const MobileTabBar = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sections = useVisibleNavSections();
  const [moreOpen, setMoreOpen] = useState(false);
  const profiles = useProfiles();
  const activeProfile = useActiveProfile();

  useEffect(() => setMoreOpen(false), [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const moreSections = useMemo(
    () =>
      sections
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => !MOBILE_TAB_PAGES.includes(item.page)),
        }))
        .filter((section) => section.items.length > 0),
    [sections],
  );

  const onMorePage = !TAB_ITEMS.some((item) => isActivePage(pathname, item.page));

  const go = (page: string) => {
    if (pathname !== page) navigate(page);
    setMoreOpen(false);
  };

  return (
    <>
      <nav className={styles.tabBar} aria-label="Primary">
        {TAB_ITEMS.map(({ page, label, icon: Icon }) => (
          <button
            key={page}
            className={cx(styles.tab, isActivePage(pathname, page) && styles.tabActive)}
            onClick={() => go(page)}
            aria-current={isActivePage(pathname, page) ? "page" : undefined}
          >
            <Icon className={styles.tabIcon} />
            <span className={styles.tabLabel}>{label}</span>
          </button>
        ))}
        <button
          className={cx(styles.tab, (moreOpen || onMorePage) && styles.tabActive)}
          onClick={() => setMoreOpen((open) => !open)}
          aria-expanded={moreOpen}
        >
          <LuEllipsis className={styles.tabIcon} />
          <span className={styles.tabLabel}>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className={styles.backdrop} onClick={() => setMoreOpen(false)}>
          <div className={styles.sheet} role="dialog" aria-label="More" onClick={(e) => e.stopPropagation()}>
            <div className={styles.grabber} aria-hidden />
            {profiles.length > 0 && (
              <div className={styles.group}>
                <span className={styles.groupTitle}>Profile</span>
                <div className={styles.groupBody}>
                  {profiles.map((profile) => (
                    <button
                      key={profile.id}
                      className={cx(styles.sheetRow, profile.id === activeProfile?.id && styles.sheetRowActive)}
                      onClick={() => {
                        setActiveProfile(profile.id);
                        setMoreOpen(false);
                      }}
                    >
                      <ProfileAvatar profile={profile} large />
                      <span className={styles.sheetLabel}>{profile.name}</span>
                      {profile.id === activeProfile?.id && <LuCheck className={styles.sheetChevron} />}
                    </button>
                  ))}
                  <button
                    className={styles.sheetRow}
                    onClick={() => {
                      setMoreOpen(false);
                      openSettings("profiles");
                    }}
                  >
                    <LuSettings2 className={styles.sheetIcon} />
                    <span className={styles.sheetLabel}>Manage profiles</span>
                    <LuChevronRight className={styles.sheetChevron} />
                  </button>
                </div>
              </div>
            )}
            {moreSections.map((section, i) => (
              <div key={section.title ?? i} className={styles.group}>
                {section.title && <span className={styles.groupTitle}>{section.title}</span>}
                <div className={styles.groupBody}>
                  {section.items.map(({ page, label, icon: Icon }) => (
                    <button
                      key={page}
                      className={cx(styles.sheetRow, isActivePage(pathname, page) && styles.sheetRowActive)}
                      onClick={() => go(page)}
                    >
                      <Icon className={styles.sheetIcon} />
                      <span className={styles.sheetLabel}>{label}</span>
                      <LuChevronRight className={styles.sheetChevron} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className={styles.group}>
              <div className={styles.groupBody}>
                {NAV_FOOTER_ITEMS.map(({ page, label, icon: Icon }) => (
                  <button
                    key={page}
                    className={cx(styles.sheetRow, isActivePage(pathname, page) && styles.sheetRowActive)}
                    onClick={() => go(page)}
                  >
                    <Icon className={styles.sheetIcon} />
                    <span className={styles.sheetLabel}>{label}</span>
                    <LuChevronRight className={styles.sheetChevron} />
                  </button>
                ))}
                <button
                  className={styles.sheetRow}
                  onClick={() => {
                    setMoreOpen(false);
                    enableOverlay(Overlay.SettingsModal);
                  }}
                >
                  <LuSettings className={styles.sheetIcon} />
                  <span className={styles.sheetLabel}>Settings</span>
                  <LuChevronRight className={styles.sheetChevron} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
