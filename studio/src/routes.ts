import type { Router } from './http.ts';
import type { Config } from './config.ts';
import { sendJson } from './http.ts';

export function registerRoutes(router: Router, _cfg: Config): void {
  router.get('/admin/api/dashboard', rc => { sendJson(rc.res, 200, {}); });
  router.get('/admin/api/agents', rc => { sendJson(rc.res, 200, []); });
  router.get('/admin/api/stream', rc => { sendJson(rc.res, 200, {}); });
  router.get('/admin/api/videos/:id/file', rc => { sendJson(rc.res, 404, {}); });
}
