import defaultLetterScale from "./defaultLetterScale.json";
import type { Course, ForeignGradeKind, School, StudentInfo } from "./types";

/** What a downloaded transcript file holds. */
export interface TranscriptFile {
  kind: typeof FILE_KIND;
  version: 1;
  savedAt: string;
  student: StudentInfo;
  schools: School[];
}

const FILE_KIND = "isa-transcript";

const uid = () => Math.random().toString(36).slice(2, 10);

const text = (value: unknown, fallback = "") =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;

const FOREIGN_KINDS: ForeignGradeKind[] = [
  "letter",
  "numeric",
  "range",
  "alphanumeric",
  "text",
];

/** A filename that sorts by student and says what it is. */
function fileName(student: StudentInfo): string {
  const who = (student.quId.trim() || student.name.trim() || "transcript")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const day = new Date().toISOString().slice(0, 10);
  return `transcript-${who || "untitled"}-${day}.json`;
}

/**
 * Saves the transcript being worked on to the visitor's computer.
 *
 * This is the stand-in for saving to DynamoDB while the backend is offline:
 * the file holds everything on the page, including each school's grading
 * scale, so `readTranscriptFile` can put it back exactly.
 */
export function downloadTranscriptFile(student: StudentInfo, schools: School[]): string {
  const payload: TranscriptFile = {
    kind: FILE_KIND,
    version: 1,
    savedAt: new Date().toISOString(),
    student,
    schools,
  };
  const name = fileName(student);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}

function parseCourse(raw: unknown): Course {
  const c = (raw ?? {}) as Record<string, unknown>;
  return {
    id: text(c.id) || uid(),
    semester: text(c.semester),
    name: text(c.name),
    credits: text(c.credits),
    grade: text(c.grade),
  };
}

function parseSchool(raw: unknown): School {
  const s = (raw ?? {}) as Record<string, unknown>;
  const scale = (s.scale ?? {}) as Record<string, unknown>;
  const foreignKind = text(scale.foreignKind) as ForeignGradeKind;
  const letterToGpa: Record<string, number> = {};
  for (const [letter, points] of Object.entries(
    (s.letterToGpa ?? {}) as Record<string, unknown>,
  )) {
    const value = typeof points === "number" ? points : Number.parseFloat(text(points));
    if (!Number.isNaN(value)) letterToGpa[letter] = value;
  }
  const rows = Array.isArray(scale.rows) ? scale.rows : [];
  return {
    id: text(s.id) || uid(),
    name: text(s.name),
    country: text(s.country),
    instituteId: text(s.instituteId),
    scale: {
      name: text(scale.name),
      country: text(scale.country) || undefined,
      foreignKind: FOREIGN_KINDS.includes(foreignKind) ? foreignKind : "letter",
      usKind: "letter",
      rows: rows.map((row) => {
        const r = (row ?? {}) as Record<string, unknown>;
        return {
          id: text(r.id) || uid(),
          foreignGrade: text(r.foreignGrade),
          usGrade: text(r.usGrade),
        };
      }),
    },
    letterToGpa:
      Object.keys(letterToGpa).length > 0 ? letterToGpa : { ...defaultLetterScale },
    courses: Array.isArray(s.courses) ? s.courses.map(parseCourse) : [],
  };
}

/**
 * Reads a file saved by `downloadTranscriptFile` back into page state.
 *
 * Everything is re-checked field by field: the file comes off someone's disk
 * and may be an older download, hand-edited, or the wrong file entirely.
 */
export async function readTranscriptFile(
  file: File,
): Promise<{ student: StudentInfo; schools: School[] }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error(`${file.name} isn't a transcript file (it isn't valid JSON).`);
  }
  const data = (parsed ?? {}) as Record<string, unknown>;
  if (data.kind !== FILE_KIND || !Array.isArray(data.schools)) {
    throw new Error(`${file.name} isn't a transcript downloaded from this site.`);
  }
  const student = (data.student ?? {}) as Record<string, unknown>;
  return {
    student: {
      name: text(student.name),
      quId: text(student.quId),
      calculatedBy: text(student.calculatedBy),
    },
    schools: data.schools.map(parseSchool),
  };
}
