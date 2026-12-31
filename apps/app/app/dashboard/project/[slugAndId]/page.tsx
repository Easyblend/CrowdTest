'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, AlertCircle, Trash, ShieldCheck, ScanLine, ChevronDown } from 'lucide-react';
import BugReportModal from '@/component/BugReportModal';
import BugCard from '@/component/BugCard';
import { Screenshot } from '@prisma/client';
import toast from 'react-hot-toast';
import { FullScreenLoader } from '@/component/FullScreenLoader';
import BugDetailModal from '@/component/BugDetailModal';
import BugSection from '@/component/BugSection';


interface Bug {
    id: string;
    title: string;
    description: string;
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
    createdAt: string;
    projectId: string;
    createdBy: string;
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
    screenshots: Screenshot[];
}

interface Project {
    id: string;
    name: string;
    url: string;
    description?: string;
    createdAt: string;
    bugs: Bug[];
    scans: Scan[];
}

interface AutomatedFinding {
    id: string;
    category: string;
    severity: string;
    confidence: string;
    url: string;
    description: string;
    request: string | null;
    statusCode: number | null;
    error: string | null;
    stack: string | null;
    createdAt: string;
}

interface Scan {
    id: string;
    status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
    pagesScanned: number;
    findingsCount: number;
    createdAt: string;
    startedAt: string | null;
    completedAt: string | null;
    error: string | null;
    findings: AutomatedFinding[];
}

interface GroupedFinding {
    finding: AutomatedFinding;
    count: number;
    urls: string[];
}

interface User {
    id: string;
    role: 'DEV' | 'TESTER' | 'ADMIN';
}

function findingSeverityClasses(severity: string) {
    switch (severity.toLowerCase()) {
        case 'critical':
            return 'bg-red-600 text-white';
        case 'high':
            return 'bg-red-100 text-red-700 ring-1 ring-red-200';
        case 'medium':
            return 'bg-amber-100 text-amber-700 ring-1 ring-amber-200';
        case 'low':
            return 'bg-blue-100 text-blue-700 ring-1 ring-blue-200';
        default:
            return 'bg-slate-100 text-slate-700 ring-1 ring-slate-200';
    }
}

function scanStatusClasses(status: Scan['status']) {
    switch (status) {
        case 'COMPLETED':
            return 'bg-emerald-100 text-emerald-700';
        case 'RUNNING':
            return 'bg-blue-100 text-blue-700';
        case 'QUEUED':
            return 'bg-slate-100 text-slate-700';
        case 'FAILED':
            return 'bg-red-100 text-red-700';
    }
}

function groupDuplicateFindings(scans: Scan[]): GroupedFinding[] {
    return scans.flatMap(scan => {
        const grouped = new Map<string, GroupedFinding>();

        for (const finding of scan.findings) {
            const key = JSON.stringify([
                finding.category,
                finding.severity,
                finding.confidence,
                finding.description,
                finding.request,
                finding.statusCode,
                finding.error,
                finding.stack,
            ]);
            const existing = grouped.get(key);

            if (existing) {
                existing.count += 1;
                if (!existing.urls.includes(finding.url)) {
                    existing.urls.push(finding.url);
                }
            } else {
                grouped.set(key, { finding, count: 1, urls: [finding.url] });
            }
        }

        return [...grouped.values()];
    });
}

export default function ProjectPage() {
    const { slugAndId } = useParams();
    const [project, setProject] = useState<Project | null>(null);
    const [loading, setLoading] = useState(true);
    const [user, setUser] = useState<User | null>(null);

    const [showBugForm, setShowBugForm] = useState(false);
    const router = useRouter();
    const [bugTitle, setBugTitle] = useState('');
    const [bugSeverity, setBugSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('LOW');
    const [bugDescription, setBugDescription] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const [selectedBug, setSelectedBug] = useState<Bug | null>(null);


    // Load project
    useEffect(() => {
        async function load() {
            try {
                const res = await fetch(`/api/projects/${slugAndId}`);
                if (!res.ok) throw new Error('Failed to fetch project');
                const data = await res.json();
                setProject(data);
            } catch (err) {
                toast.error("Could not load project.");
            } finally {
                setLoading(false);
            }
        }
        load();
    }, [slugAndId]);

    // Load current user
    useEffect(() => {
        async function loadUser() {
            try {
                const res = await fetch('/api/me'); // /api/me returning { id, role }
                if (!res.ok) throw new Error('Failed to fetch user');
                const data: User = await res.json();
                setUser(data);
            } catch (err) {
                toast.error("This didn't work.")
            }
        }
        loadUser();
    }, []);

    const handleDeleteBug = async (bugId: string): Promise<void> => {
        const res = await fetch(`/api/bugs/${bugId}`, { method: "DELETE" });
        if (!res.ok) throw new Error("Failed");

        setProject(prev => prev ? {
            ...prev,
            bugs: prev.bugs.filter(b => b.id !== bugId)
        } : prev);
    };

    const handleDeleteProject = async (): Promise<void> => {
        try {
            const res = await fetch(`/api/projects/${slugAndId}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Failed to delete project");
            toast.success("Project deleted");
            router.push('/dashboard');
        } catch (error) {
            toast.error("Failed to delete project");
        }
    }

    if (loading) return FullScreenLoader();

    if (!project) return (
        <div className="min-h-screen flex flex-col gap-4 items-center justify-center bg-linear-to-br from-slate-50 to-slate-100">
            <AlertCircle className="w-12 h-12 text-red-500" />
            <p className="text-red-600 text-xl font-semibold">Project not found</p>
            <Link href="/dashboard" className="text-blue-600 hover:underline flex items-center gap-2">
                <ArrowLeft className="w-4 h-4" /> Go back
            </Link>
        </div>
    );

    const handleSubmitBug = async (
        title: string,
        description: string,
        severity: "LOW" | "MEDIUM" | "HIGH",
        bugImage?: File
    ) => {
        try {
            const form = new FormData();
            form.append("title", title);
            form.append("description", description);
            form.append("severity", severity);

            if (bugImage) {
                form.append("screenshot", bugImage);
            }

            const res = await fetch(`/api/projects/${slugAndId}/bugs`, {
                method: "POST",
                body: form,
            });

            if (!res.ok) {
                const err = await res.json().catch(() => null);
                throw new Error(err?.error || "Failed to submit bug");
            }

            const newBug = await res.json();

            setProject(prev =>
                prev
                    ? {
                        ...prev,
                        bugs: [newBug, ...prev.bugs],
                    }
                    : prev
            );

            setShowBugForm(false);

            toast.success("Bug successfully reported");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to submit bug");
            throw err; // 🔥 IMPORTANT so child knows it failed
        }
    };

    const unresolvedBugs = project.bugs
        .filter(b => b.status === 'OPEN' || b.status === 'IN_PROGRESS')
        .map(b => ({ ...b, screenshots: b.screenshots ?? [] }));
    const automatedFindings = groupDuplicateFindings(project.scans ?? []);
    const latestScan = (project.scans ?? [])[0] ?? null;

    const onStatusChange = (bugId: string, status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED') => {
        setProject(prev => {
            if (!prev) return prev;

            return {
                ...prev,
                bugs: prev.bugs.map(b =>
                    b.id === bugId ? { ...b, status } : b
                ),
            };
        });
    };

    return (
        <main className="h-max min-h-screen bg-linear-to-br from-slate-50 via-slate-50 to-blue-50 p-6 md:p-5">
            <div className="max-w-6xl mx-auto">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:justify-between md:items-start mb-8 gap-4">
                    <div>
                        <h1 className="text-3xl md:text-4xl font-bold text-slate-900 mb-3 wrap-break-word">
                            {project.name}
                        </h1>

                        <a
                            href={project.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline flex items-center gap-1"
                        >
                            {project.url}
                            <ExternalLink className="w-4 h-4" />
                        </a>
                    </div>

                    <div className="flex items-center gap-3">
                        <Link
                            href="/dashboard"
                            className="px-4 py-2 text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition flex items-center gap-2"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Back
                        </Link>

                        <button
                            onClick={() => {
                                handleDeleteProject()
                            }}
                            className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition flex items-center gap-2 shadow-sm"
                        >
                            <Trash className="w-4 h-4" />
                            Delete
                        </button>
                    </div>
                </div>

                {/* Project Overview */}
                <div className="grid gap-6 lg:grid-cols-[1.8fr_0.95fr] mb-8">
                    <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm hover:shadow-md transition">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-4">
                            <div>
                                <h2 className="text-xl font-semibold text-slate-900">Project overview</h2>
                                <p className="text-sm text-slate-500 mt-1">
                                    A quick summary and timeline for this project.
                                </p>
                            </div>
                            <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-3 py-1 text-xs font-medium">
                                Created {new Date(project.createdAt).toLocaleDateString(undefined, {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                })} • {new Date(project.createdAt).toLocaleTimeString(undefined, {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                })}
                            </span>
                        </div>

                        <p className="text-slate-700 text-md leading-relaxed min-h-[120px]">
                            {project.description ?? "No description has been added for this project yet. Use the bug report form below to share issues and help improve the experience."}
                        </p>
                    </div>

                    <div className="space-y-4">
                        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm hover:shadow-md transition">
                            <h3 className="text-lg font-semibold text-slate-900 mb-3">Project stats</h3>
                            <div className="grid gap-3">
                                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                                    <span className="text-sm text-slate-600">Open bugs</span>
                                    <span className="text-sm font-semibold text-slate-900">{unresolvedBugs.length}</span>
                                </div>
                                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                                    <span className="text-sm text-slate-600">Resolved bugs</span>
                                    <span className="text-sm font-semibold text-slate-900">{project.bugs.filter(b => b.status === 'RESOLVED').length}</span>
                                </div>
                                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                                    <span className="text-sm text-slate-600">Total reports</span>
                                    <span className="text-sm font-semibold text-slate-900">{project.bugs.length}</span>
                                </div>
                                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                                    <span className="text-sm text-slate-600">Automated findings</span>
                                    <span className="text-sm font-semibold text-slate-900">{automatedFindings.length}</span>
                                </div>
                            </div>
                        </div>

                        {(user?.role === 'TESTER' || user?.role === 'ADMIN') && (
                            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm hover:shadow-md transition">
                                <p className="text-slate-700 text-sm mb-4">
                                    Share new issues or improvements with the team.
                                </p>
                                <button
                                    onClick={() => setShowBugForm(!showBugForm)}
                                    className="w-full px-4 py-3 bg-red-500 text-white rounded-xl hover:bg-red-600 transition font-medium"
                                >
                                    {showBugForm ? 'Cancel' : 'Report a bug'}
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* Bug Form */}
                {showBugForm && (
                    <BugReportModal
                        onClose={() => setShowBugForm(false)}
                        onSubmit={handleSubmitBug}
                    />

                )}

                {/* Automated QA Findings */}
                <section className="mb-8 bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
                        <div className="flex items-start gap-3">
                            <div className="mt-0.5 flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                                <ShieldCheck className="size-5" />
                            </div>
                            <div>
                                <h2 className="text-xl font-semibold text-slate-900">Automated QA Findings</h2>
                                <p className="text-sm text-slate-500 mt-1">
                                    Results from the latest automated security and quality scans.
                                </p>
                            </div>
                        </div>

                        {latestScan && (
                            <div className="flex items-center gap-2">
                                <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${scanStatusClasses(latestScan.status)}`}>
                                    {latestScan.status}
                                </span>
                                {latestScan.completedAt && (
                                    <span className="text-xs text-slate-500">
                                        {new Date(latestScan.completedAt).toLocaleDateString()}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    {latestScan?.status === 'FAILED' && latestScan.error && (
                        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                            Scan failed: {latestScan.error}
                        </div>
                    )}

                    {automatedFindings.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
                            <ScanLine className="mx-auto size-8 text-slate-400 mb-3" />
                            <p className="text-sm font-semibold text-slate-700">No automated findings</p>
                            <p className="text-xs text-slate-500 mt-1">
                                {latestScan
                                    ? `${latestScan.pagesScanned} page${latestScan.pagesScanned === 1 ? '' : 's'} scanned in the latest run.`
                                    : 'Findings will appear here after the first automated scan completes.'}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {automatedFindings.map(({ finding, count, urls }) => (
                                <article
                                    key={finding.id}
                                    className="rounded-2xl border border-slate-200 p-5 transition hover:border-blue-200 hover:shadow-sm"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2 mb-2">
                                                <span className={`inline-flex rounded-md px-2 py-1 text-[10px] font-mono font-semibold uppercase ${findingSeverityClasses(finding.severity)}`}>
                                                    {finding.severity}
                                                </span>
                                                <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-mono font-semibold uppercase text-slate-600">
                                                    {finding.category}
                                                </span>
                                                <span className="text-[10px] font-mono uppercase text-slate-400">
                                                    {finding.confidence} confidence
                                                </span>
                                                {count > 1 && (
                                                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-mono font-semibold text-slate-600">
                                                        {count} occurrences across {urls.length} URL{urls.length === 1 ? '' : 's'}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-sm font-medium text-slate-800 leading-relaxed">
                                                {finding.description}
                                            </p>
                                        </div>

                                        {finding.statusCode !== null && (
                                            <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-mono font-semibold text-slate-600">
                                                HTTP {finding.statusCode}
                                            </span>
                                        )}
                                    </div>

                                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                                        {urls.length === 1 ? (
                                            <a
                                                href={urls[0]}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex max-w-full items-center gap-1 text-blue-600 hover:text-blue-800 hover:underline"
                                            >
                                                <ExternalLink className="size-3.5 shrink-0" />
                                                <span className="truncate">{urls[0]}</span>
                                            </a>
                                        ) : (
                                            <details className="group w-full">
                                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/60 [&::-webkit-details-marker]:hidden">
                                                    <span className="flex min-w-0 items-center gap-2">
                                                        <ExternalLink className="size-3.5 shrink-0 text-blue-600" />
                                                        <span>Show affected URLs</span>
                                                        <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200">
                                                            {urls.length}
                                                        </span>
                                                    </span>
                                                    <ChevronDown className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                                                </summary>
                                                <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-100 bg-white p-2">
                                                    {urls.map(url => (
                                                        <li key={url} className="flex min-w-0 items-start gap-2 rounded-lg px-2.5 py-2 transition hover:bg-slate-50">
                                                            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-blue-400" />
                                                            <a
                                                                href={url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="min-w-0 break-all text-xs leading-relaxed text-blue-700 hover:text-blue-900 hover:underline"
                                                            >
                                                                {url}
                                                            </a>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </details>
                                        )}
                                        {finding.request && (
                                            <span className="rounded-md bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-600">
                                                {finding.request}
                                            </span>
                                        )}
                                    </div>

                                    {finding.error && (
                                        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                                            {finding.error}
                                        </p>
                                    )}
                                </article>
                            ))}
                        </div>
                    )}
                </section>

                {/* Bugs Section */}

                <BugSection
                    title="Bug Reports"
                    bugs={unresolvedBugs}
                    emptyMessage="No bugs reported yet"
                    emptySubMessage="Keep up the great work! 🎉"
                    onBugClick={setSelectedBug}
                    onDelete={handleDeleteBug}
                    badgeColor="blue"
                />

                <BugSection
                    title="Resolved Bugs"
                    bugs={project.bugs.filter(b => b.status === 'RESOLVED')}
                    emptyMessage="No resolved bugs yet"
                    emptySubMessage="Keep pushing forward! 🛠️"
                    onBugClick={setSelectedBug}
                    onDelete={handleDeleteBug}
                    badgeColor="green"
                />
                {selectedBug && (
                    <BugDetailModal
                        bug={selectedBug}
                        onClose={() => setSelectedBug(null)}
                        onStatusChange={onStatusChange}
                    />
                )}
            </div>
        </main>
    );
}
