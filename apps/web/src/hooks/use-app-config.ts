"use client";

import { useCallback, useEffect, useState } from "react";
import { analytics } from "@/lib/analytics";
import { fetchAppConfig } from "@/lib/config/client";
import { defaultAppConfig, type AppConfig } from "@/lib/config/schema";

export type ConfigStatus = "loading" | "ready" | "error";

export interface AppConfigState {
  readonly config: AppConfig;
  readonly status: ConfigStatus;
  readonly error: string | null;
  readonly reload: () => void;
}

/**
 * Carga la configuración pública una vez y cae a los valores por defecto si el
 * endpoint falla. La UI nunca se bloquea por no poder leer los flags.
 */
export function useAppConfig(): AppConfigState {
  const [config, setConfig] = useState<AppConfig>(defaultAppConfig);
  const [status, setStatus] = useState<ConfigStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetchAppConfig({ signal: controller.signal })
      .then((loaded) => {
        if (!active) {
          return;
        }
        setConfig(loaded);
        setStatus("ready");
        analytics.track({ name: "config_loaded", props: { version: loaded.version } });
      })
      .catch((cause: unknown) => {
        if (!active || controller.signal.aborted) {
          return;
        }
        setConfig(defaultAppConfig);
        setStatus("error");
        setError(cause instanceof Error ? cause.message : "No se pudo cargar la configuración.");
        analytics.track({ name: "error_shown", props: { code: "config_unavailable" } });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  const reload = useCallback(() => {
    setStatus("loading");
    setError(null);
    setAttempt((value) => value + 1);
  }, []);

  return { config, status, error, reload };
}
