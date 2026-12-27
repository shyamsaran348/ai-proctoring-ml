// Labels for MCQ metadata. Keys match MCQQuestion.difficulty / question_type on the server.

export const DIFFICULTY_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export const QUESTION_TYPES = [
  { value: 'recall', label: 'Recall', description: 'Facts, definitions and terms from the notes' },
  { value: 'conceptual', label: 'Understanding', description: 'Why or how something works' },
  { value: 'application', label: 'Application', description: 'Use an idea in a new situation' },
  { value: 'analysis', label: 'Analysis', description: 'Compare, reason through steps, spot the subtle difference' },
  { value: 'code', label: 'Code reading', description: 'Predict output or find the bug (for programming notes)' },
];

export const TYPE_LABELS = Object.fromEntries(QUESTION_TYPES.map((t) => [t.value, t.label]));

export const DIFFICULTY_TONE = { easy: 'success', medium: 'warning', hard: 'danger' };
