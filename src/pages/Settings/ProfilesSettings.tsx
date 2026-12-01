import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import { refreshProfiles, setActiveProfile, useActiveProfile, useProfiles } from "@/store/ProfileStore";
import { toaster } from "@/components/ui/toaster";
import { Group, Row } from "./SettingsParts";
import styles from "./Settings.module.scss";

export function ProfilesSettings() {
  const service = useExpenseTrackerService();
  const profiles = useProfiles();
  const active = useActiveProfile();
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fail = (title: string, description?: string) => toaster.create({ title, description, type: "error" });

  const add = async () => {
    setAdding(true);
    try {
      const res = await service.createProfile(newName);
      if (res.status >= 400 || !res.message) return fail("Couldn't add the profile", res.header);
      await refreshProfiles(service);
      setNewName("");
      setActiveProfile(res.message.id);
      toaster.create({ title: `Switched to ${res.message.name}`, description: "It starts empty.", type: "success" });
    } finally {
      setAdding(false);
    }
  };

  const rename = async (id: string) => {
    setBusyId(id);
    try {
      const res = await service.renameProfile(id, renameValue);
      if (res.status >= 400) return fail("Couldn't rename it", res.header);
      await refreshProfiles(service);
      setRenamingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string, name: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setBusyId(id);
    try {
      const res = await service.deleteProfile(id);
      if (res.status >= 400) return fail("Couldn't delete it", res.header);
      await refreshProfiles(service);
      toaster.create({
        title: `Deleted ${name}`,
        description: res.message?.backupPath ? `A backup was saved first: ${res.message.backupPath}` : undefined,
        type: "success",
        duration: 12000,
      });
    } finally {
      setBusyId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <>
      <Group
        title="Profiles"
        footer="Each profile keeps its own transactions, budgets, accounts and settings. Profiles are for organizing, not security: anyone who can open the app can open any profile."
      >
        {profiles.map((profile) => {
          const isActive = profile.id === active?.id;
          const isRenaming = renamingId === profile.id;
          const confirming = confirmDeleteId === profile.id;
          return (
            <Row
              key={profile.id}
              label={
                isRenaming ? (
                  <input
                    className={styles.search}
                    autoFocus
                    value={renameValue}
                    maxLength={40}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void rename(profile.id);
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                    aria-label={`New name for ${profile.name}`}
                  />
                ) : (
                  profile.name
                )
              }
              description={isActive ? "Using now" : undefined}
            >
              {isRenaming ? (
                <>
                  <Button size="xs" colorPalette="blue" loading={busyId === profile.id} onClick={() => rename(profile.id)}>
                    Save
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setRenamingId(null)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <>
                  {!isActive && (
                    <Button size="xs" variant="outline" onClick={() => setActiveProfile(profile.id)}>
                      Switch
                    </Button>
                  )}
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setRenamingId(profile.id);
                      setRenameValue(profile.name);
                      setConfirmDeleteId(null);
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    size="xs"
                    variant={confirming ? "solid" : "ghost"}
                    colorPalette="red"
                    disabled={profiles.length < 2}
                    title={profiles.length < 2 ? "You need at least one profile" : undefined}
                    loading={busyId === profile.id}
                    onClick={() => remove(profile.id, profile.name)}
                    onBlur={() => setConfirmDeleteId((c) => (c === profile.id ? null : c))}
                  >
                    {confirming ? "Delete its data?" : "Delete"}
                  </Button>
                </>
              )}
            </Row>
          );
        })}
      </Group>

      <Group title="Add a profile" footer="A new profile starts empty. Switch between profiles from the sidebar.">
        <Row stacked label="Name" description="For example Mom, Dad or a child's name.">
          <input
            className={styles.search}
            value={newName}
            maxLength={40}
            placeholder="Profile name"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && newName.trim() && void add()}
            aria-label="New profile name"
          />
          <Button size="xs" colorPalette="blue" loading={adding} disabled={!newName.trim()} onClick={add}>
            Add profile
          </Button>
        </Row>
      </Group>
    </>
  );
}
