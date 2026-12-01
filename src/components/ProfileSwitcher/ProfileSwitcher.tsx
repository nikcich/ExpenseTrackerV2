import { Menu, Portal } from "@chakra-ui/react";
import cx from "classnames";
import { LuCheck, LuSettings2 } from "react-icons/lu";
import type { Profile } from "@/services/ExpenseTrackerService";
import { setActiveProfile, useActiveProfile, useProfiles } from "@/store/ProfileStore";
import { openSettings } from "@/store/SettingsNavStore";
import styles from "./ProfileSwitcher.module.scss";

const hueOf = (id: string) => {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return hash;
};

export function ProfileAvatar({ profile, large }: { profile: Profile; large?: boolean }) {
  return (
    <span
      className={cx(styles.avatar, large && styles.avatarLarge)}
      style={{ backgroundColor: `hsl(${hueOf(profile.id)} 45% 42%)` }}
      aria-hidden
    >
      {profile.name.trim().charAt(0) || "?"}
    </span>
  );
}

export function ProfileSwitcher({ expanded }: { expanded: boolean }) {
  const profiles = useProfiles();
  const active = useActiveProfile();
  if (!active) return null;

  return (
    <Menu.Root positioning={{ placement: "right-end" }}>
      <Menu.Trigger asChild>
        <button className={styles.trigger} aria-label={`Profile: ${active.name}. Switch profile`} title={`Profile: ${active.name}`}>
          <ProfileAvatar profile={active} />
          {expanded && <span className={styles.name}>{active.name}</span>}
        </button>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content minW="13rem">
            <Menu.ItemGroup>
              <Menu.ItemGroupLabel>Profile</Menu.ItemGroupLabel>
              {profiles.map((profile) => (
                <Menu.Item key={profile.id} value={profile.id} onClick={() => setActiveProfile(profile.id)}>
                  <span className={styles.item}>
                    <ProfileAvatar profile={profile} />
                    <span className={styles.itemName}>{profile.name}</span>
                    {profile.id === active.id && <LuCheck className={styles.check} />}
                  </span>
                </Menu.Item>
              ))}
            </Menu.ItemGroup>
            <Menu.Separator />
            <Menu.Item value="manage" onClick={() => openSettings("profiles")}>
              <span className={styles.item}>
                <LuSettings2 />
                <span className={styles.itemName}>Manage profiles…</span>
              </span>
            </Menu.Item>
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}
