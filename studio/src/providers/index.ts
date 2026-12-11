import { getSetting, type Db } from '../db.ts';
import type { Config } from '../config.ts';
import type { Provider } from '../types.ts';
import { localProvider } from './local.ts';
import { claudeProvider } from './claude.ts';

/**
 * Picks the AI provider. The free local one is the default. A paid provider is used only when the owner switched it on
 * in the settings AND allowed paid providers in the server configuration AND supplied a key.
 */
export function getProvider(cfg: Config, db: Db, fetchFn: typeof fetch = fetch): Provider {
  const chosen = getSetting<string>(db, 'provider', 'lokaal');
  if (chosen === 'claude' && cfg.allowPaidProviders && cfg.anthropicApiKey) return claudeProvider(cfg.anthropicApiKey, fetchFn, getSetting<string>(db, 'claudeModel', 'claude-sonnet-5-5'));
  return localProvider;
}
