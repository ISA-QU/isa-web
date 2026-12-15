"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import defaultLetterScale from "../lib/defaultLetterScale.json";
import type { Course, GradingScale, School, StudentInfo } from "../lib/types";
import { calculateGpa } from "../lib/gpa";
import { downloadReport } from "../lib/exportPdf";
import { formatGpa } from "../lib/format";
import { SchoolCard } from "../components/SchoolCard";
import { ScaleLibrary } from "../components/ScaleLibrary";
import { asset } from "../lib/basePath";
import {
  deleteTranscript,
  findTranscript,
  getTranscript,
  saveTranscript,
  type SavedGradeScale,
} from "../lib/api";
import { AccountMenu } from "../components/AccountMenu";
import { OfflineBlur } from "../components/Offline";
import { BACKEND_ENABLED } from "../lib/backend";
import { downloadTranscriptFile, readTranscriptFile } from "../lib/transcriptFile";

const uid = () => Math.random().toString(36).slice(2, 10);

const makeInitialScale = (): GradingScale => ({
  name: "",
  foreignKind: "letter",
  usKind: "letter",
  rows: [
    { id: uid(), foreignGrade: "A", usGrade: "A" },
    { id: uid(), foreignGrade: "B", usGrade: "B" },
    { id: uid(), foreignGrade: "C", usGrade: "C" },
    { id: uid(), foreignGrade: "D", usGrade: "D" },
    { id: uid(), foreignGrade: "F", usGrade: "F" },
  ],
});

const makeInitialCourses = (): Course[] => [
  { id: uid(), semester: "1", name: "", credits: "", grade: "" },
];

const makeInitialSchool = (): School => ({
  id: uid(),
  name: "",
  country: "",
  instituteId: "",
  scale: makeInitialScale(),
  letterToGpa: { ...defaultLetterScale },
  courses: makeInitialCourses(),
});

const saveButtonCls =
  "rounded-md border border-[#0F2D52] bg-white px-4 py-2 text-sm font-semibold text-[#0F2D52] transition hover:bg-[#0F2D52] hover:text-white disabled:opacity-50";

const headerButtonCls =
  "inline-flex items-center gap-1.5 rounded-md border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/20";

const backIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-3.5 w-3.5"
  >
    <path
      fillRule="evenodd"
      d="M12.79 5.23a.75.75 0 010 1.06L9.06 10l3.73 3.71a.75.75 0 11-1.06 1.06l-4.25-4.24a.75.75 0 010-1.06l4.25-4.24a.75.75 0 011.06 0z"
      clipRule="evenodd"
    />
  </svg>
);

const initialStudent: StudentInfo = {
  name: "",
  quId: "",
  calculatedBy: "",
};

export default function CalculatorClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const studentIdParam = searchParams.get("id") || "";
  const [student, setStudent] = useState<StudentInfo>(initialStudent);
  const [schools, setSchools] = useState<School[]>(() => [makeInitialSchool()]);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  // Whether the id in the URL has been loaded yet. Deriving "loading" from it
  // beats a flag set inside the effect, which costs an extra render pass.
  const [scalesOpen, setScalesOpen] = useState(true);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const hydrating =
    BACKEND_ENABLED && studentIdParam !== "" && loadedId !== studentIdParam;

  useEffect(() => {
    // Nothing to load from while the backend is offline; the page starts blank
    // and transcripts come in from a downloaded file instead.
    if (!BACKEND_ENABLED || !studentIdParam) return;
    let cancelled = false;
    getTranscript(studentIdParam)
      .then((res) => {
        if (cancelled || !res.snapshot) return;
        setStudent(res.snapshot.student);
        setSchools(res.snapshot.schools);
      })
      .catch((e) => {
        if (!cancelled) setSaveMsg(`Load failed: ${e.message}`);
      })
      .finally(() => {
        if (!cancelled) setLoadedId(studentIdParam);
      });
    return () => {
      cancelled = true;
    };
  }, [studentIdParam]);

  const schoolStats = useMemo(
    () =>
      schools.map((s) => ({
        school: s,
        ...calculateGpa(s.courses, s.scale, s.letterToGpa),
      })),
    [schools],
  );

  const cumulative = useMemo(() => {
    let totalPoints = 0;
    let totalCredits = 0;
    for (const s of schoolStats) {
      for (const c of s.converted) {
        if (c.gpaPoints !== null && c.credits !== null) {
          totalPoints += c.gpaPoints * c.credits;
          totalCredits += c.credits;
        }
      }
    }
    return {
      gpa: totalCredits > 0 ? totalPoints / totalCredits : null,
      totalCredits,
    };
  }, [schoolStats]);

  const handleClear = () => {
    if (!confirm("Clear all data on this page? This cannot be undone.")) return;
    setStudent(initialStudent);
    setSchools([makeInitialSchool()]);
    setSaveMsg(null);
    // Drop ?id= so this is a blank transcript again and returning to the URL
    // later does not reload the student. `router.replace("/calculator")` leaves
    // the query in place on this statically exported route; replaceState drops
    // it and still syncs useSearchParams, so the load effect sees no id.
    window.history.replaceState(null, "", window.location.pathname);
  };

  const updateSchool = (id: string, update: (school: School) => School) => {
    setSchools((prev) => prev.map((s) => (s.id === id ? update(s) : s)));
  };

  const addSchool = () => {
    setSchools((prev) => [...prev, makeInitialSchool()]);
  };

  const applySavedScale = (schoolId: string, saved: SavedGradeScale) => {
    const hasLetterMap =
      saved.letterToGpa &&
      typeof saved.letterToGpa === "object" &&
      Object.keys(saved.letterToGpa).length > 0;
    setSchools((prev) =>
      prev.map((s) =>
        s.id === schoolId
          ? {
              ...s,
              instituteId: saved.instituteId,
              country: s.country.trim() || saved.country || "",
              scale: {
                ...s.scale,
                name: saved.name,
                country: saved.country,
                foreignKind: saved.foreignKind,
                rows: Object.entries(saved.scale || {}).map(([foreign, us]) => ({
                  id: uid(),
                  foreignGrade: foreign,
                  usGrade: us,
                })),
              },
              ...(hasLetterMap ? { letterToGpa: { ...saved.letterToGpa } } : {}),
            }
          : s,
      ),
    );
  };

  const removeSchool = (id: string) => {
    setSchools((prev) => prev.filter((s) => s.id !== id));
  };

  const handleDownload = async () => {
    await downloadReport({
      student,
      schools: schoolStats.map((s) => ({
        school: s.school,
        converted: s.converted,
        gpa: s.gpa,
        totalCredits: s.totalCredits,
      })),
      cumulativeGpa: cumulative.gpa,
      cumulativeCredits: cumulative.totalCredits,
    });
  };

  const handleSaveToComputer = () => {
    const name = downloadTranscriptFile(student, schools);
    setSaveMsg(`Downloaded ${name}. Open it here later to carry on.`);
  };

  const handleOpenFromComputer = async (file: File) => {
    try {
      const loaded = await readTranscriptFile(file);
      setStudent(loaded.student);
      setSchools(
        loaded.schools.length > 0 ? loaded.schools : [makeInitialSchool()],
      );
      // The file is the source now, so drop any ?id= left from a stored record.
      window.history.replaceState(null, "", window.location.pathname);
      setSaveMsg(`Opened ${file.name}.`);
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveTranscript = async () => {
    const studentId = student.quId.trim();
    if (!studentId) {
      setSaveMsg("QU ID is required to save.");
      return;
    }
    setSaving(true);
    setSaveMsg(null);
    const firstSchool = schools[0];
    try {
      // Saving under an ID we did not open replaces whatever is stored there,
      // so look it up first: a mistyped QU ID would otherwise quietly overwrite
      // another student's transcript.
      if (studentId !== studentIdParam) {
        const existing = await findTranscript(studentId);
        if (existing) {
          const owner = existing.meta?.name?.trim();
          const savedAt = existing.meta?.updatedAt
            ? new Date(existing.meta.updatedAt).toLocaleDateString()
            : null;
          const describe = `${owner ? `a transcript for ${owner}` : "a transcript"}${
            savedAt ? `, saved ${savedAt}` : ""
          }`;
          const proceed = confirm(
            `QU ID ${studentId} already has ${describe}.\n\n` +
              "Saving replaces it. Check the QU ID before continuing.",
          );
          if (!proceed) {
            setSaveMsg(`Not saved. QU ID ${studentId} is already in use.`);
            return;
          }
        }
      }

      await saveTranscript({
        studentId,
        name: student.name,
        cumulativeGpa: cumulative.gpa,
        totalCredits: cumulative.totalCredits,
        college: firstSchool?.name || "",
        instituteId: firstSchool?.instituteId || "",
        schools: schoolStats.map((s) => ({
          schoolId: s.school.id,
          schoolName: s.school.name,
          country: s.school.country,
          instituteId: s.school.instituteId,
          gpa: s.gpa,
          credits: s.totalCredits,
        })),
        snapshot: { student, schools, savedAt: Date.now() },
      });
      // A changed QU ID writes a new record and leaves the one we opened behind,
      // so offer to remove it rather than silently keeping two copies.
      let message = "Saved.";
      if (studentIdParam && studentIdParam !== studentId) {
        const remove = confirm(
          `Saved as ${studentId}.\n\n` +
            `This transcript was opened as ${studentIdParam}, and that record still ` +
            "exists. Delete the old one?",
        );
        if (remove) {
          try {
            await deleteTranscript(studentIdParam);
            message = `Saved as ${studentId}. Deleted the old record ${studentIdParam}.`;
          } catch (e) {
            message =
              `Saved as ${studentId}, but deleting ${studentIdParam} failed: ` +
              `${e instanceof Error ? e.message : String(e)}`;
          }
        } else {
          message = `Saved as ${studentId}. Kept the old record ${studentIdParam}.`;
        }
      }
      setSaveMsg(message);

      if (studentIdParam !== studentId) {
        router.replace(`/calculator?id=${encodeURIComponent(studentId)}`);
      }
    } catch (e) {
      setSaveMsg(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm transition focus:border-[#0F2D52] focus:outline-none focus:ring-2 focus:ring-[#0F2D52]/20";

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-[#0F2D52] text-white">
        <div className="mx-auto flex max-w-[1700px] items-center justify-between gap-6 px-6 py-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Office of International Admissions
              <span className="text-[#F1B82D]">.</span>
            </h1>
            <p className="mt-1 text-sm text-slate-200">
              Foreign-to-US GPA calculator for Quinnipiac University.
            </p>
            <div className="mt-3 flex items-center gap-2">
              {BACKEND_ENABLED ? (
                <Link
                  href="/transcript"
                  aria-label="Back to transcripts"
                  className={headerButtonCls}
                >
                  {backIcon}
                  Transcripts
                </Link>
              ) : (
                // Stored transcripts live in DynamoDB, so the list has nothing
                // to show: left in place, blurred, rather than disappearing.
                <OfflineBlur>
                  <span className={headerButtonCls}>
                    {backIcon}
                    Transcripts
                  </span>
                </OfflineBlur>
              )}
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear all data"
                className="inline-flex items-center gap-1.5 rounded-md border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/20"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-3.5 w-3.5"
                >
                  <path
                    fillRule="evenodd"
                    d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z"
                    clipRule="evenodd"
                  />
                </svg>
                Clear
              </button>
              <AccountMenu size="sm" />
            </div>
          </div>
          <Image
            src={asset("/QUwhitebg.png")}
            alt="Quinnipiac University"
            width={1501}
            height={406}
            priority
            className="h-12 w-auto shrink-0 sm:h-14"
          />
        </div>
        <div className="h-1 bg-[#F1B82D]" />
      </header>

      <main className="mx-auto max-w-[1700px] px-6 py-8">
        {!BACKEND_ENABLED && (
          <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="font-semibold">Working offline.</span> The calculator runs
            entirely in this browser and needs no sign-in. Saved transcripts and the grade-scale
            library are unavailable while the backend is down, so they are blurred — use{" "}
            <span className="font-medium">Save to computer</span> to keep a transcript and{" "}
            <span className="font-medium">Open from computer</span> to bring it back.
          </div>
        )}
        <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
          {/* Left: the transcript being worked on. */}
          <div className="min-w-0 flex-1 space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-[#0F2D52]">Student information</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Name</span>
                  <input
                    className={inputCls}
                    value={student.name}
                    onChange={(e) => setStudent({ ...student, name: e.target.value })}
                    placeholder="Bruce Wayne"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">QU ID</span>
                  <input
                    className={inputCls}
                    value={student.quId}
                    onChange={(e) => setStudent({ ...student, quId: e.target.value })}
                    placeholder="2680540"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Calculated by (username)</span>
                  <input
                    className={inputCls}
                    value={student.calculatedBy}
                    onChange={(e) => setStudent({ ...student, calculatedBy: e.target.value })}
                    placeholder="Matan Odell"
                  />
                </label>
              </div>
            </section>

            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-[#0F2D52]">Foreign schools</h2>
                  <p className="text-sm text-slate-500">
                    Add a school for each transcript. Each has its own grading scale and courses.
                  </p>
                </div>
                <button
                  onClick={addSchool}
                  className="rounded-md border border-[#0F2D52] bg-white px-3 py-1.5 text-sm font-medium text-[#0F2D52] transition hover:bg-[#0F2D52] hover:text-white"
                >
                  + Add school
                </button>
              </div>

              {schoolStats.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                  No schools yet. Click <span className="font-medium">+ Add school</span> to begin.
                </div>
              ) : (
                schoolStats.map((s, i) => (
                  <SchoolCard
                    key={s.school.id}
                    school={s.school}
                    index={i}
                    converted={s.converted}
                    gpa={s.gpa}
                    totalCredits={s.totalCredits}
                    defaultExpanded={i === 0}
                    onChange={(update) => updateSchool(s.school.id, update)}
                    onRemove={() => removeSchool(s.school.id)}
                  />
                ))
              )}
            </section>

            <section className="rounded-xl border border-[#0F2D52] bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-500">Cumulative GPA</div>
                  <div className="mt-1 inline-flex items-baseline rounded-md bg-[#0F2D52] px-4 py-2">
                    <span className="text-4xl font-bold text-[#F1B82D]">
                      {cumulative.gpa !== null ? formatGpa(cumulative.gpa) : "—"}
                    </span>
                    <span className="ml-2 text-base text-slate-200">/4</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Across {cumulative.totalCredits.toFixed(2)} credits · {schools.length} school
                    {schools.length === 1 ? "" : "s"}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className="flex flex-wrap justify-end gap-2">
                    {BACKEND_ENABLED ? (
                      <button
                        onClick={handleSaveTranscript}
                        disabled={saving || hydrating}
                        className={saveButtonCls}
                      >
                        {(() => {
                          const isUpdate =
                            !!studentIdParam &&
                            student.quId.trim() === studentIdParam;
                          if (saving) return isUpdate ? "Updating…" : "Saving…";
                          return isUpdate ? "Update transcript" : "Save transcript";
                        })()}
                      </button>
                    ) : (
                      <OfflineBlur>
                        <span className={saveButtonCls}>Save transcript</span>
                      </OfflineBlur>
                    )}
                    <button
                      onClick={() => fileInput.current?.click()}
                      className="rounded-md border border-[#0F2D52] bg-white px-4 py-2 text-sm font-semibold text-[#0F2D52] transition hover:bg-[#0F2D52] hover:text-white"
                      title="Open a transcript saved to this computer"
                    >
                      Open from computer
                    </button>
                    <input
                      ref={fileInput}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        // Reset first, so picking the same file twice reopens it.
                        e.target.value = "";
                        if (file) void handleOpenFromComputer(file);
                      }}
                    />
                    <button
                      onClick={handleSaveToComputer}
                      className="rounded-md border border-[#0F2D52] bg-white px-4 py-2 text-sm font-semibold text-[#0F2D52] transition hover:bg-[#0F2D52] hover:text-white"
                      title="Download this transcript as a file you can open here again"
                    >
                      Save to computer
                    </button>
                    <button
                      onClick={handleDownload}
                      className="rounded-md bg-[#0F2D52] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1B3F6D] focus:outline-none focus:ring-2 focus:ring-[#F1B82D]"
                    >
                      Download PDF report
                    </button>
                  </div>
                  {saveMsg && (
                    <div className="text-xs text-slate-600">{saveMsg}</div>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Right: the saved scales, to look up and pull in. Read-only;
              every edit happens in the school card on the left. */}
          <ScaleLibrary
            schools={schools.map((s) => ({ id: s.id, name: s.name }))}
            onUse={applySavedScale}
            open={scalesOpen}
            onToggle={() => setScalesOpen((openNow) => !openNow)}
          />
        </div>
      </main>

      <footer className="mx-auto max-w-[1700px] px-6 pb-8 text-center text-xs text-slate-400">
        Office of International Admissions · Quinnipiac University
      </footer>
    </div>
  );
}
