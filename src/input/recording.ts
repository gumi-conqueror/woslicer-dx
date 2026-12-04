/** The `KeyboardEvent.code` of a key text; synthetic events can lack `code`. */
export function codeForKey(key: string): string {
  return key === ' ' ? 'Space' : `Key${key.toUpperCase()}`;
}
/** The physical key of an event. */
export function eventCode(event: Pick<KeyboardEvent, 'code' | 'key'>): string {
  return event.code || codeForKey(event.key);
}
/** Display text of a physical key code: `KeyZ` becomes `Z`. */
export function codeLabel(code: string): string {
  return code.replace(/^Key/, '');
}
