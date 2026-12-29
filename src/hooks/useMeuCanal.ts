import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { loadSegmentEnabled, syncSegmentPreferences } from "@/lib/segmentPush";
import {
  loadMeuCanalPrefs,
  saveMeuCanalPrefs,
  toggleFollowCompetition,
  toggleFollowSport,
  toggleFollowTeam,
  MEU_CANAL_STORAGE_KEY,
  type MeuCanalPrefs,
} from "@/lib/meuCanal";

export const MEU_CANAL_CHANGED_EVENT = "canalbrito:meu-canal-changed";

/**
 * Estado das preferências do Meu Canal, sincronizado com o localStorage
 * deste dispositivo (sem login, sem conta). Mudanças avisam os outros
 * componentes da mesma página (evento) e, com o aviso automático
 * ligado, sincronizam o segmento push na hora — seguir um time na
 * Programação já passa a avisar, sem precisar abrir o Meu Canal.
 */
export function useMeuCanal() {
  const [prefs, setPrefs] = useState<MeuCanalPrefs>(() => loadMeuCanalPrefs());

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === MEU_CANAL_STORAGE_KEY) setPrefs(loadMeuCanalPrefs());
    };
    const onChanged = () => setPrefs(loadMeuCanalPrefs());
    window.addEventListener("storage", onStorage);
    window.addEventListener(MEU_CANAL_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(MEU_CANAL_CHANGED_EVENT, onChanged);
    };
  }, []);

  const update = useCallback((next: MeuCanalPrefs) => {
    setPrefs(next);
    saveMeuCanalPrefs(next);
    try {
      window.dispatchEvent(new CustomEvent(MEU_CANAL_CHANGED_EVENT));
    } catch {
      /* noop */
    }
    // Segmento ligado: o banco precisa saber dos follows novos já,
    // senão o aviso automático só atualizaria ao abrir o Meu Canal.
    // Best-effort: erro nunca quebra o follow.
    if (loadSegmentEnabled() && "serviceWorker" in navigator) {
      void navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          if (!sub) return;
          return syncSegmentPreferences(sub.endpoint, next, true, {
            upsertPreferences: async (args) => {
              await supabase.rpc("upsert_push_preferences", {
                _endpoint: args.endpoint,
                _teams: args.teams,
                _sports: args.sports,
                _competitions: args.competitions,
                _enabled: args.enabled,
              });
            },
          });
        })
        .catch(() => undefined);
    }
  }, []);

  const toggleTeam = useCallback(
    (team: string) => update(toggleFollowTeam(prefs, team)),
    [prefs, update],
  );
  const toggleSport = useCallback(
    (sport: string) => update(toggleFollowSport(prefs, sport)),
    [prefs, update],
  );
  const toggleCompetition = useCallback(
    (competition: string) => update(toggleFollowCompetition(prefs, competition)),
    [prefs, update],
  );
  const clearAll = useCallback(() => update({ teams: [], sports: [], competitions: [] }), [update]);

  return { prefs, toggleTeam, toggleSport, toggleCompetition, clearAll };
}
