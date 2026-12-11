import { createGhClient, GhCfg } from './config';
import { redactSecrets } from '../../security';
import { errMsg } from '../../http';

export type GhClient = ReturnType<typeof createGhClient>;

export function makeClient(cfgOf: () => GhCfg): GhClient {
  return createGhClient(cfgOf);
}

export function handleGhError(e: unknown): { ok: false; error: string } {
  return { ok: false, error: redactSecrets(errMsg(e)) };
}