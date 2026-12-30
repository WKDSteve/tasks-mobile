<script lang="ts">
  // The player for a place in a recording of a report: the window of the kit, which is a sheet at the lower edge on a
  // phone. The recording is read from the PC when a place is tapped, held in the memory of the page only while the
  // window is open, and never kept on the phone.
  import { untrack } from 'svelte';
  import { sourceHolder } from 'appkit-ui/video-source';
  import { stampText, type Chapter, type VideoFloatLabels } from 'appkit-ui/video-time';
  import VideoFloat from 'appkit-ui/VideoFloat.svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import { askChapters, isSound, MAX_PHONE_BYTES, partsOf, readRecording, RecordingError, type Ask } from '../lib/recording';
  import { reportsTranslator } from '../lib/reportsTexts';

  let {
    app,
    lang,
    place,
    onclose,
  }: { app: App; lang: Lang; place: { report: string; file: string; start: number; ask: number } | null; onclose: () => void } = $props();

  const rt = $derived(reportsTranslator(lang));
  // Own words: those of the kit (`kitTexts`) come as one block with all its components, and would join the start of the
  // page. The phone writes no places and no chapters, so the words for that stay empty.
  const labels = $derived<VideoFloatLabels>({
    close: rt('player.close'),
    chapters: rt('player.chapters'),
    loading: rt('player.loading'),
    loadingPercent: rt('player.loading_percent'),
    position: rt('player.position'),
    nowChapter: rt('player.now'),
    noChapters: '',
    insertStamp: '',
    insertStampHint: '',
    chapterHere: '',
    chapterHereHint: '',
  });
  const holder = sourceHolder(URL, MAX_PHONE_BYTES);

  let src = $state<string | null>(null);
  let progress = $state<number | null>(null);
  let problem = $state<'not_here' | 'missing' | 'changed' | 'too_large' | 'failed' | null>(null);
  let chapters = $state.raw<Chapter[]>([]);
  let float: { leadTo(seconds: number): void } | undefined = $state();
  /** The recording that is held or on its way; null: the next ask reads. */
  let held: string | null = null;

  $effect(() => {
    const wanted = place;
    untrack(() => void turnTo(wanted));
  });
  $effect(() => () => holder.close());

  async function turnTo(wanted: typeof place): Promise<void> {
    const key = wanted && `${wanted.report}\n${wanted.file}`;
    // The same recording again: it is there (or coming), only the place is led to.
    if (wanted && key === held && problem === null) return float?.leadTo(wanted.start);
    held = key;
    src = progress = problem = null;
    chapters = [];
    if (!wanted) return holder.close();
    const { report, file } = wanted;
    const ask: Ask = (query, init) => app.recording(query, init);
    void askChapters(ask, report, file).then((read) => {
      if (held === key) chapters = read;
    });
    const answer = await holder.open(
      (signal, heard) => readRecording(partsOf(ask, report, file), signal, heard),
      (done, total) => (progress = total ? done / total : null),
    );
    if (answer === 'gone') return;
    if (answer === 'too_large') problem = answer;
    else if ('url' in answer) src = answer.url;
    else problem = answer.failed instanceof RecordingError ? answer.failed.problem : 'failed';
  }
</script>

<VideoFloat
  bind:this={float}
  open={place !== null}
  {src}
  title={place ? markHidden(place.file.slice(place.file.lastIndexOf('/') + 1)) : ''}
  start={place?.start ?? 0}
  sound={place !== null && isSound(place.file)}
  {chapters}
  {progress}
  problem={place && problem ? rt(`recording.${problem}`, { at: stampText(place.start) }) : null}
  {onclose}
  {labels}
/>

<style>
  /* The words the kit's window has only for a screen reader: this page does not load the kit's base styles. */
  :global([data-video-float] .sr-only) {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
