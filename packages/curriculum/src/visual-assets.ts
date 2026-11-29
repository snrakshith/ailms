import { readFileSync } from 'node:fs';
import type { CourseAsset, CurriculumCourse } from './index.js';

type VisualType = NonNullable<CourseAsset['visualType']>;
type VisualAssetRow = {
  asset_id: string;
  lesson_id: string;
  lesson_title: string;
  asset_type: VisualType;
  scope: string;
  path: string;
  media_type: string;
  description: string;
  alt_text: string;
};

const visualAssetRoot = (curriculumKey: string) =>
  new URL(`../data/visual-learning/${curriculumKey}/`, import.meta.url);

function parseCsv(source: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else value += character;
    } else if (character === '"') quoted = true;
    else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\n') {
      row.push(value.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      value = '';
    } else value += character;
  }
  if (value || row.length) rows.push([...row, value]);
  const [headers, ...data] = rows;
  return data
    .filter((values) => values.length === headers.length)
    .map((values) =>
      Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])),
    );
}

const visualKinds = new Set<VisualType>([
  'overview',
  'scenario',
  'subtopic',
  'trace',
  'animation',
  'playground',
  'mindmap',
]);

const titleFor = (row: VisualAssetRow) => {
  const labels: Record<VisualType, string> = {
    overview: 'Concept overview',
    scenario: 'Worked scenario',
    subtopic: 'Concept deep dive',
    trace: 'Step-by-step trace',
    animation: 'Animated walkthrough',
    playground: 'Interactive playground',
    mindmap: 'Learning map',
  };
  return `${labels[row.asset_type]}: ${row.lesson_title}`;
};

/** Reads the supplied visual-edition catalog and keeps its lesson IDs and asset paths intact. */
export function curatedLessonVisualAssets(
  subject: CurriculumCourse,
  curriculumKey: string,
): CourseAsset[] {
  const root = visualAssetRoot(curriculumKey);
  const rows = parseCsv(
    readFileSync(new URL('visual-assets.csv', root), 'utf8'),
  ) as VisualAssetRow[];
  const lessonIds = new Set(subject.lessons.map((lesson) => lesson.id));
  return rows
    .filter(
      (row) =>
        row.scope === 'lesson' &&
        lessonIds.has(row.lesson_id) &&
        visualKinds.has(row.asset_type) &&
        (row.media_type === 'image/svg+xml' || row.media_type === 'text/html'),
    )
    .map((row) => {
      const lesson = subject.lessons.find((item) => item.id === row.lesson_id)!;
      const sourcePath = `visual-learning/${curriculumKey}/${row.path}`;
      return {
        id: `visual:${curriculumKey}:${row.asset_id}`,
        title: titleFor(row),
        kind: row.media_type === 'text/html' ? 'visualization' : 'diagram',
        path: sourcePath,
        trackId: lesson.trackId,
        moduleId: lesson.moduleId,
        lessonId: lesson.id,
        altText: row.alt_text,
        caption: row.description,
        primaryVisual: row.asset_type === 'overview',
        visualType: row.asset_type,
        source: readFileSync(new URL(row.path, root), 'utf8'),
      };
    });
}
