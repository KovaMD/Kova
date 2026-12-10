// True while an input method editor (pinyin, kana, Hangul...) is composing.
// Chinese, Japanese and Korean users press Enter to accept a candidate and
// Escape to cancel one; those keys belong to the IME, so text-field keydown
// handlers must ignore them instead of submitting or closing.
//
// isComposing alone isn't enough: WebKit (macOS, and WebKitGTK on Linux) fires
// compositionend *before* the Enter keydown that commits the text, so that
// event reports isComposing === false. It still carries keyCode 229, the
// "IME is processing this key" marker every engine uses.
export function isImeComposing(e: { nativeEvent?: KeyboardEvent; keyCode?: number; isComposing?: boolean }): boolean {
  const native = e.nativeEvent ?? (e as KeyboardEvent);
  return Boolean(native.isComposing) || native.keyCode === 229 || e.keyCode === 229;
}
