import { useMemo } from "react";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { useStorageRevision } from "./useNow";

/** Не переносим замеры из предыдущего аккаунта даже на один кадр. */
export function useBiomechanicsProfile(accountId?: string) {
  const revision = useStorageRevision(["tyaga:biomechanics-profile-change", "storage"]);
  return useMemo(() => {
    void revision;
    return BiomechanicsProfileStore.read(undefined, accountId);
  }, [accountId, revision]);
}
