# Asset naming and taxonomy

- Domain: `ai`, `devops`, `devsecops`, `dsa`.
- Track: original track ID + readable slug (e.g. `g--generative-ai-and-agent-engineering` — use actual manifest value).
- Module: original module ID + readable slug.
- Lesson: original lesson ID + readable slug. For DSA preserve the day number in the title slug.
- Asset type: `overview`, `scenario`, `subtopic`, `trace`, `animation`, `playground`, `mindmap`.
- Name: `lesson-id--subtopic-slug--asset-type--01.svg` or `.html`; mind maps use module/track ID.
- Assessment ID: `LESSON-VQ01` (visual short answer), `LESSON-VI01` (whiteboard interview), `LESSON-VS-SUBTOPIC` (simulation prediction).

IDs and types are independent of filenames and labels. For later additions, use the next unused variant; never recycle IDs. Filter and sort using the manifest, not fuzzy filename parsing. Preserve old path mappings during migrations.

## Sort fields

`track_order`, `module_order`, `lesson_order`, `asset_type_order` are integer fields derived from the curriculum (0 denotes not applicable for higher-scope maps). The manifest is pre-sorted. Example sort: domain → track_order → module_order → lesson_order → asset_type_order → subtopic. Use stable `asset_id` for references. Extract into a short directory path on Windows to avoid legacy MAX_PATH limitations.
