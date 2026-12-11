// Word count for the status bar (and the speaking-time estimate built on it).
//
// Uses Intl.Segmenter where available: it finds word boundaries for languages
// written without spaces (Chinese, Japanese, Thai) from ICU's dictionaries,
// and keeps "doesn't" or "Präsentation" as one word. The fallback regex is
// Unicode-aware, unlike the old ASCII-only /\b\w+\b/, which counted Chinese
// text as zero words and split words at accented letters.
type WordSegmenter = { segment(text: string): Iterable<{ isWordLike?: boolean }> };

const FALLBACK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

let segmenter: WordSegmenter | null | undefined;

function getSegmenter(): WordSegmenter | null {
  if (segmenter === undefined) {
    const Segmenter = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => WordSegmenter }).Segmenter;
    segmenter = Segmenter ? new Segmenter(undefined, { granularity: 'word' }) : null;
  }
  return segmenter;
}

export function countWordsFallback(text: string): number {
  return (text.match(FALLBACK_RE) ?? []).length;
}

export function countWords(text: string): number {
  const seg = getSegmenter();
  if (!seg) return countWordsFallback(text);
  let n = 0;
  for (const s of seg.segment(text)) if (s.isWordLike) n++;
  return n;
}
