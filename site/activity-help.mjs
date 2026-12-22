// A renderer reports an outcome only when the student checks a task.
// This state machine is shared across subjects and has no renderer dependencies.
export function nextActivityHelp(slide, state, action) {
  const empty = { misses: 0, hintsUsed: 0, activityOffered: false, completed: false };
  const previous = state ?? empty;
  if (previous.completed) return { state: previous, effect: { kind: 'complete' } };

  const support = slide.support;
  if (action.type === 'check') {
    switch (action.outcome) {
      case 'invalid':
        return { state: previous, effect: { kind: 'invalid' } };
      case 'met':
        return { state: { ...previous, completed: true }, effect: { kind: 'complete' } };
      case 'retry': {
        const missed = { ...previous, misses: previous.misses + 1 };
        if (missed.misses >= (support?.afterMisses ?? 2) && support?.activity && !previous.activityOffered) {
          return { state: { ...missed, activityOffered: true }, effect: {
            kind: 'offer-activity', activity: support.activity
          } };
        }
        return { state: missed, effect: { kind: 'try-again' } };
      }
      default:
        throw new TypeError('Unknown activity outcome');
    }
  }
  if (action.type === 'hint') {
    const text = support?.hints?.[previous.hintsUsed];
    if (!text) return { state: previous, effect: { kind: 'no-more-hints' } };
    return { state: { ...previous, hintsUsed: previous.hintsUsed + 1 }, effect: { kind: 'show-hint', text } };
  }
  if (action.type === 'return') return { state: previous, effect: { kind: 'resume' } };
  throw new TypeError('Unknown activity action');
}
