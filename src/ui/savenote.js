// What a person is told after saving something: the sync engine's answer in plain words (null = it already said enough).
export function saveNote(res) {
  if (res?.ok) return 'Saved.';
  if (res?.reason === 'readonly') return 'This sheet is read-only for you, so nothing was saved.';
  if (res?.reason === 'conflict') return null; // sync already toasted who changed it
  return 'Not saved. Check your connection and try again.';
}
