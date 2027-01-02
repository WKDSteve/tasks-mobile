// The texts of the view that loads a vault from GitHub, loaded with it (its panel has the words of the kit).

import { lookup } from 'appkit-ui/i18n';
import type { Lang } from './i18n';

const de = {
  'card.title': 'Vault von GitHub',
  'card.hint': 'Ohne PC: Die App lädt den Vault aus deinem Repo auf dieses Handy. Sie liest nur und ändert nichts auf GitHub.',
  'shown': 'Geladene Bereiche: {areas}',
  'areas.title': 'Welche Bereiche laden?',
  'areas.person': 'Im Repo steht nicht, was aufs Handy darf. Darum ist alles zu, bis du es hier freigibst. Nur was du ankreuzt, wird geladen.',
  'areas.file': 'Das Repo gibt diese Bereiche frei (areas.json).',
  'areas.closed_one': '1 weiterer Bereich ist gesperrt und wird nicht geladen.',
  'areas.closed': '{n} weitere Bereiche sind gesperrt und werden nicht geladen.',
  'areas.legend': 'Bereiche',
  'areas.files_one': '1 Datei',
  'areas.files': '{n} Dateien',
  'areas.all': 'Alle',
  'areas.none': 'Wähle mindestens einen Bereich.',
  'areas.load': 'Laden',
  'areas.cancel': 'Abbrechen',
  'refused-repo': 'Dieser Vault gehört nicht auf ein Handy. Es wurde nichts geladen.',
  'no-areas': 'In diesem Repo ist kein Vault mit Bereichen.',
  'bad-classes': 'Die Datei areas.json in diesem Repo ist nicht lesbar. Darum wird nichts freigegeben.',
  'all-closed': 'In diesem Repo ist kein Bereich für ein Handy freigegeben. Auf diesem Handy liegt nichts davon.',
  'nothing-chosen': 'Keiner der gewählten Bereiche ist noch freigegeben. Es wurde nichts geladen.',
} as const;

export type GithubTextKey = keyof typeof de;

const en: Record<GithubTextKey, string> = {
  'card.title': 'Vault from GitHub',
  'card.hint': 'Without the PC: the app loads the vault out of your repository onto this phone. It only reads and changes nothing on GitHub.',
  'shown': 'Loaded areas: {areas}',
  'areas.title': 'Which areas to load?',
  'areas.person': 'The repository does not say what may go to a phone. So everything is closed until you release it here. Only what you tick is loaded.',
  'areas.file': 'The repository releases these areas (areas.json).',
  'areas.closed_one': '1 more area is closed and is not loaded.',
  'areas.closed': '{n} more areas are closed and are not loaded.',
  'areas.legend': 'Areas',
  'areas.files_one': '1 file',
  'areas.files': '{n} files',
  'areas.all': 'All',
  'areas.none': 'Choose at least one area.',
  'areas.load': 'Load',
  'areas.cancel': 'Cancel',
  'refused-repo': 'This vault does not belong on a phone. Nothing was loaded.',
  'no-areas': 'This repository has no vault with areas.',
  'bad-classes': 'The file areas.json of this repository cannot be read. So nothing is released.',
  'all-closed': 'This repository releases no area for a phone. Nothing of it is on this phone.',
  'nothing-chosen': 'None of the chosen areas is released any more. Nothing was loaded.',
};

const DICTIONARIES = { de, en } as const;

export type GithubTranslate = (key: GithubTextKey, params?: Record<string, string | number>) => string;

export function githubTexts(lang: Lang): GithubTranslate {
  return (key, params = {}) => lookup(DICTIONARIES[lang], key, params);
}

const REFUSALS: ReadonlySet<string> = new Set<GithubTextKey>(['refused-repo', 'no-areas', 'bad-classes', 'all-closed', 'nothing-chosen']);

/** An error of the part with the words of its refusal; any other stays as it is (the panel reads its `kind`). */
export function inWords(t: GithubTranslate, error: unknown): unknown {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && REFUSALS.has(code) ? new Error(t(code as GithubTextKey)) : error;
}
