// A stand-in for the part the shell brings beside the page (`vault/vault.js`, src/lib/phoneVault.ts): a made-up account
// with made-up repositories, and the routes of the hub over the areas that were chosen. It reaches no network and
// keeps its state in `localStorage`, so it lives through the reload after a load. tools/serve.mjs serves it with the
// build for the shell; the real part is tested in tasks-desktop, with the engine and a stand-in for GitHub.

export const PHONE_VAULT_VERSION = 1;

const KEY = 'stand-in.vault';
/** What the test switches: `{ viewerFails, closed: [areas], failFetch }`. */
const switches = () => JSON.parse(localStorage.getItem('stand-in.switches') ?? '{}');
const loaded = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');

const DAY = Date.parse('2027-01-02T09:00:00Z');
const repo = (fullName, description, days, more = {}) => ({ fullName, private: true, defaultBranch: 'main', canPush: false, description, changedAt: DAY - days * 86_400_000, ...more });
const REPOS = [
  repo('sample/family-vault', 'Tasks of the house and the garden', 1),
  repo('sample/shared-vault', 'A vault that says what may go to a phone', 3),
  repo('sample/notes', null, 20, { private: false }),
];
const AREAS = { garden: 2, house: 1, workshop: 1 };
const TASKS = [
  { id: 'garden/shed', area: 'garden', title: 'Paint the shed', status: 'open', etag: 'e1' },
  { id: 'garden/beds', area: 'garden', title: 'Plan the beds', status: 'open', etag: 'e2' },
  { id: 'house/roof', area: 'house', title: 'Mend the roof', status: 'open', etag: 'e3' },
  { id: 'workshop/bench', area: 'workshop', title: 'Build a bench', status: 'open', etag: 'e4' },
];

const refusal = (code) => Object.assign(new Error(code), { code });
const github = (kind) => Object.assign(new Error(kind), { kind });

function answer(path) {
  if (switches().failFetch) throw new Error('the engine did not start');
  const { areas } = loaded();
  const tasks = TASKS.filter((t) => areas.includes(t.area));
  switch (path) {
    case '/api/tasks/hello':
      return { instance: 'web', version: 'phone-1', engine: { ready: true, problem: null, capabilities: [] } };
    case '/api/tasks/device':
      return { kind: 'tasks.device', level: 'read' };
    case '/api/tasks/areas':
      return { kind: 'tasks.areas', areas: areas.map((name) => ({ name, data_class: 'internal' })) };
    case '/api/tasks/snapshot':
      return { kind: 'tasks.snapshot', rev: 'r1', areas: areas.map((name) => ({ name, by_status: { open: tasks.filter((t) => t.area === name).length } })), tasks };
    case '/api/tasks/next':
      return { kind: 'tasks.next', task: null, alternatives: [] };
    default:
      return null;
  }
}

export function openPhoneVault({ tokens }) {
  const viewer = { login: 'sample', expiresAt: Date.now() + 90 * 86_400_000 };
  const client = {
    viewer: async () => viewer,
    repoList: async () => ({ repos: REPOS, more: false }),
    repo: async (name) => {
      const found = REPOS.find((r) => r.fullName === name);
      if (!found) throw github('not-found');
      return found;
    },
  };
  const look = async (name) => {
    if (name === 'sample/notes') throw refusal('no-areas');
    const all = Object.entries(AREAS).map(([area, files]) => ({ name: area, files }));
    return name === 'sample/shared-vault' ? { areas: all.slice(0, 2), closed: 1, by: 'file' } : { areas: all, closed: 0, by: 'person' };
  };
  return {
    templateUrl: 'https://github.com/settings/personal-access-tokens/new?name=tasks+mobile&contents=read',
    info: async () => {
      const copy = loaded();
      return copy && { source: { kind: 'github', repo: copy.repo, branch: copy.branch }, readAt: copy.readAt, conflicts: [], areas: copy.areas };
    },
    viewer: async () => ((await tokens.load()) === null ? null : viewer),
    saveToken: async (token) => {
      if (!token.startsWith('github_pat_')) throw github('unauthorized');
      await tokens.save(token);
      return viewer;
    },
    github: async () => ((await tokens.load()) === null ? null : client),
    look,
    load: async (name, branch, areas) => localStorage.setItem(KEY, JSON.stringify({ repo: name, branch, areas: [...areas], readAt: DAY })),
    pull: async () => {
      const copy = loaded();
      const areas = copy.areas.filter((a) => !(switches().closed ?? []).includes(a));
      if (areas.length === 0) {
        localStorage.removeItem(KEY);
        throw refusal('all-closed');
      }
      localStorage.setItem(KEY, JSON.stringify({ ...copy, areas, readAt: DAY + 3_600_000 }));
      return { taken: copy.areas.filter((a) => !areas.includes(a)), conflicts: [] };
    },
    forget: async () => {
      localStorage.removeItem(KEY);
      await tokens.forget();
    },
    fetch: async (input) => {
      const doc = answer(new URL(input, location.href).pathname);
      return new Response(JSON.stringify(doc ?? { error: { code: 'not_available', message: 'not here' } }), { status: doc ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
    },
  };
}
