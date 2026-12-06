import { createClipLabeler } from '../ai/content';
import { createFaceDetector } from '../ai/faceModel';
import { MemoryStore } from '../people/memory';
import { analyzeAll, buildPlanInputs, type AnalysisResult, type FaceGroup } from '../pipeline/analyze';
import { buildPlan } from '../plan/plan';
import type { PlanEntry } from '../types';
import { button, h, mount } from './dom';
import { moveEntry, renameCategory } from './edits';
import { exportScreen } from './exportScreen';
import { importScreen } from './importScreen';
import { overviewScreen } from './overviewScreen';
import { answerGroup, nextQuestion } from './people';
import { peopleScreen } from './peopleScreen';

export function startApp(root: HTMLElement) {
  const memory = new MemoryStore();
  const labeler = createClipLabeler();
  const faces = createFaceDetector();
  let result: AnalysisResult;
  let entries: PlanEntry[] = [];
  const skipped = new Set<FaceGroup>();
  const fileMap = () => new Map(result.items.map((i) => [i.id, i.file]));

  function showStart(notice?: string) {
    mount(root, importScreen({
      notice, onFiles: analyze,
      onExportMemory: async () => {
        const url = URL.createObjectURL(new Blob([await memory.exportJson()], { type: 'application/json' }));
        const a = h('a', { href: url, download: 'foto-sorteer-geheugen.json' }); a.click(); URL.revokeObjectURL(url);
      },
      onImportMemory: async (f) => {
        try { await memory.importJson(await f.text()); showStart('Geheugen geïmporteerd.'); }
        catch (e) { showStart((e as Error).message); }
      },
    }));
  }

  async function analyze(files: File[]) {
    const ctrl = new AbortController();
    const bar = h('progress', { value: 0, max: 1 });
    const label = h('p', {}, 'Bezig met voorbereiden… De eerste keer worden de AI-modellen gedownload; dat kan even duren.');
    mount(root, h('section', {}, h('h2', {}, 'Bezig met sorteren'), label, bar, button('Stoppen', () => ctrl.abort())));
    try {
      result = await analyzeAll(files, { labeler, faces, memory }, {
        signal: ctrl.signal,
        onProgress: (d, t) => { bar.max = t; bar.value = d; label.textContent = `${d} van ${t} bestanden bekeken`; },
      });
    } catch (e) {
      showStart((e as Error).name === 'AbortError' ? 'Gestopt. Er is niets veranderd aan je bestanden.' : `Er ging iets mis: ${(e as Error).message}`);
      return;
    }
    if (!result.items.length) { showStart('Geen foto’s of video’s gevonden.'); return; }
    skipped.clear();
    askNext();
  }

  function askNext() {
    const group = nextQuestion(result.faceGroups, skipped);
    if (!group) { buildOverview(); return; }
    const remaining = result.faceGroups.filter((g) => !g.known && !skipped.has(g)).length;
    mount(root, peopleScreen({
      group, files: fileMap(), remaining,
      onAnswer: async (r) => { await answerGroup(group, r, memory); askNext(); },
      onSkip: () => { skipped.add(group); askNext(); },
      onDone: () => buildOverview(),
    }));
  }

  async function buildOverview() {
    entries = buildPlan(buildPlanInputs(result, await memory.load()));
    renderOverview();
  }
  function renderOverview() {
    mount(root, overviewScreen({
      entries,
      onRename: (o, n) => { entries = renameCategory(entries, o, n); renderOverview(); },
      onMove: (id, c) => { entries = moveEntry(entries, id, c); renderOverview(); },
      onNext: () => mount(root, exportScreen({ entries, files: fileMap(), onRestart: () => showStart() })),
    }));
  }

  showStart();
}
