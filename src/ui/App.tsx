import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Bell,
  CalendarBlank,
  CheckCircle,
  Clock,
  DownloadSimple,
  FilmSlate,
  GearSix,
  House,
  ListBullets,
  MagnifyingGlass,
  Moon,
  Play,
  PlayCircle,
  PlugsConnected,
  Plus,
  Sparkle,
  SquaresFour,
  Sun,
  Trash,
  TrendUp,
  VideoCamera,
  Waveform,
  XCircle,
} from "@phosphor-icons/react";
import {
  api,
  type DoctorReport,
  type LogRow,
  type ProjectDto,
  type StudioStats,
  type StyleDto,
  type VariantDto,
  type VoiceDto,
} from "./lib/api";
import { ProjectInspector } from "./components/ProjectInspector";
import { VoiceSwapDrawer } from "./components/VoiceSwapDrawer";
import { NewProjectModal } from "./components/NewProjectModal";
import { StudioClientBadge } from "./components/BrandIcons";
import { PipelineStepper } from "./components/PipelineStepper";
import { StyleLibraryView } from "./views/StyleLibraryView";
import { VoiceStudioView } from "./views/VoiceStudioView";
import { McpConnectionsView } from "./views/McpConnectionsView";

type NavKey = "home" | "styles" | "voices" | "mcp" | "settings";
type StatusFilter = "all" | "rendering" | "completed" | "failed";

function formatDatePretty(ts: number): string {
  try {
    return new Date(ts).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatLogTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString("en-GB", { hour12: false });
  } catch {
    return "--:--:--";
  }
}

function Sparkline({ color, pathD, id }: { color: string; pathD: string; id: string }) {
  return (
    <svg viewBox="0 0 112 24" className="w-full h-5.5 overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${pathD} L 112 24 L 0 24 Z`} fill={`url(#${id})`} />
      <path d={pathD} fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const App: React.FC = () => {
  const [nav, setNav] = useState<NavKey>("home");
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("oneshot_studio_theme") === "dark";
    } catch {
      return false;
    }
  });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  const [doctor, setDoctor] = useState<DoctorReport | null>(null);
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [stats, setStats] = useState<StudioStats>({
    totalProjects: 0,
    renderingCount: 0,
    completedCount: 0,
    failedCount: 0,
    successRate: 100,
    avgRenderSeconds: 0,
  });
  const [styles, setStyles] = useState<StyleDto[]>([]);
  const [voices, setVoices] = useState<VoiceDto[]>([]);
  const [voiceStatus, setVoiceStatus] = useState<{ online: boolean; url: string }>({
    online: false,
    url: "http://127.0.0.1:17493",
  });
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [sseConnected, setSseConnected] = useState(false);

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [swapVariant, setSwapVariant] = useState<VariantDto | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newModalStyle, setNewModalStyle] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [announcement, setAnnouncement] = useState("");

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  const announce = useCallback((msg: string) => {
    setAnnouncement("");
    window.setTimeout(() => setAnnouncement(msg), 20);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("oneshot_studio_theme", dark ? "dark" : "light");
    } catch {
      // ignore storage failure
    }
  }, [dark]);

  const fetchProjects = useCallback(async () => {
    try {
      const res = await api.getProjects();
      setProjects(res.projects);
      setStats(res.stats);
      setSelectedProjectId((prev) => {
        if (prev && res.projects.some((p) => p.id === prev)) return prev;
        return res.projects[0]?.id ?? null;
      });
    } catch {
      // keep stale state on transient network error
    }
  }, []);

  const fetchStyles = useCallback(async () => {
    try {
      const res = await api.getStyles();
      setStyles(res.styles);
    } catch {
      // ignore
    }
  }, []);

  const fetchVoices = useCallback(async () => {
    try {
      const res = await api.getVoices();
      setVoices(res.voices);
      setVoiceStatus({ online: res.online, url: res.url });
    } catch {
      // ignore
    }
  }, []);

  const fetchDoctor = useCallback(async () => {
    try {
      const res = await api.getDoctor();
      setDoctor(res);
    } catch {
      // ignore
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await api.getLogs();
      setLogs(res.logs);
    } catch {
      // ignore
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) return;
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      fetchProjects();
      fetchDoctor();
    }, 280);
  }, [fetchProjects, fetchDoctor]);

  useEffect(() => {
    fetchDoctor();
    fetchProjects();
    fetchStyles();
    fetchVoices();
    fetchLogs();
  }, [fetchDoctor, fetchProjects, fetchStyles, fetchVoices, fetchLogs]);

  // Real-time SSE bus
  useEffect(() => {
    const es = new EventSource("/api/v1/events");
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    const onLog = (ev: MessageEvent) => {
      try {
        const row = JSON.parse(ev.data) as LogRow;
        if (!row || typeof row.seq !== "number") return;
        setLogs((prev) => {
          if (prev.some((x) => x.seq === row.seq)) return prev;
          const next = [...prev, row];
          return next.length > 250 ? next.slice(next.length - 250) : next;
        });
      } catch {
        // ignore
      }
    };

    const onJobUpdated = (ev: MessageEvent) => {
      scheduleRefresh();
      try {
        const data = JSON.parse(ev.data) as { status?: string };
        if (data?.status === "done") announce("Một video trong hàng đợi vừa render xong.");
        if (data?.status === "failed") announce("Một tác vụ render gặp lỗi, hãy kiểm tra Live Activity.");
      } catch {
        // ignore
      }
    };

    const onProjectOrVariant = () => scheduleRefresh();
    const onStyleUpdated = () => fetchStyles();

    es.addEventListener("log", onLog);
    es.addEventListener("job_updated", onJobUpdated);
    es.addEventListener("project_updated", onProjectOrVariant);
    es.addEventListener("variant_updated", onProjectOrVariant);
    es.addEventListener("style_updated", onStyleUpdated);

    return () => {
      es.close();
      if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
    };
  }, [scheduleRefresh, fetchStyles, announce]);

  useEffect(() => {
    if (!autoScroll || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [logs, autoScroll]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setNav("home");
        window.setTimeout(() => searchInputRef.current?.focus(), 30);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (statusFilter === "rendering" && p.status !== "running" && p.status !== "rendering" && p.status !== "queued") return false;
      if (statusFilter === "completed" && p.status !== "done" && p.status !== "completed" && p.status !== "partial") return false;
      if (statusFilter === "failed" && p.status !== "failed") return false;
      if (clientFilter !== "all" && p.clientTag !== clientFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          p.name.toLowerCase().includes(q) ||
          p.product.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)) ||
          p.variants.some((v) => v.styleId.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [projects, statusFilter, clientFilter, searchQuery]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? filteredProjects[0] ?? null,
    [projects, selectedProjectId, filteredProjects],
  );

  useEffect(() => {
    if (!activeProject) {
      setSelectedVariantId(null);
      return;
    }
    if (!activeProject.variants.some((v) => v.id === selectedVariantId)) {
      const firstDone = activeProject.variants.find((v) => v.status === "done") ?? activeProject.variants[0];
      setSelectedVariantId(firstDone?.id ?? null);
    }
  }, [activeProject, selectedVariantId]);

  const handleToggleApprove = async (variant: VariantDto) => {
    try {
      await api.setVariantApproval(variant.id, !variant.approved);
      await fetchProjects();
      announce(variant.approved ? "Đã bỏ đánh dấu duyệt biến thể." : "Đã duyệt biến thể sẵn sàng đăng.");
    } catch {
      // ignore
    }
  };

  const handleOpenConcat = async (variant: VariantDto) => {
    try {
      await api.openInConcat(variant.id);
      announce("Đang mở dự án biến thể trong Concat.app.");
    } catch (e) {
      announce(e instanceof Error ? e.message : "Không thể mở Concat.app");
    }
  };

  const handleDeleteProject = async (e: React.MouseEvent, project: ProjectDto) => {
    e.stopPropagation();
    if (!window.confirm(`Xoá dự án "${project.name}" khỏi Studio?`)) return;
    await api.deleteProject(project.id);
    if (selectedProjectId === project.id) setSelectedProjectId(null);
    await fetchProjects();
    announce(`Đã xoá dự án ${project.name}.`);
  };

  const handleClearLogs = async () => {
    await api.clearLogs();
    setLogs([]);
  };

  const readySamplesCount = styles.filter((s) => s.sampleStatus === "ready").length;

  const navItems: Array<{
    key: NavKey;
    label: string;
    Icon: React.ComponentType<{ size?: number; weight?: "duotone" | "fill" | "regular" | "bold"; className?: string }>;
    badge?: string;
  }> = [
    { key: "home", label: "Home", Icon: House, badge: stats.renderingCount > 0 ? String(stats.renderingCount) : undefined },
    { key: "styles", label: "Style Library", Icon: SquaresFour, badge: `${readySamplesCount}/${styles.length || 10}` },
    { key: "voices", label: "Voice Studio", Icon: Waveform, badge: voiceStatus.online ? `${voices.length}` : "Off" },
    { key: "mcp", label: "MCP Connections", Icon: PlugsConnected },
    { key: "settings", label: "Settings", Icon: GearSix },
  ];

  return (
    <div className="min-h-[100dvh] flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Skip link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#5E4FF5] focus:text-white focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Polite milestone announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Left Sidebar (224px — Seamless Luminous Silk Ribbon) */}
      <aside className="w-[224px] shrink-0 studio-sidebar-mesh border-r border-[var(--border-subtle)] flex flex-col justify-between px-3.5 py-4 sticky top-0 h-[100dvh]">
        <div className="space-y-6">
          {/* 3D Nano Banana Brand Mark */}
          <div className="flex items-center gap-2.5 px-1 pt-0.5">
            <div className="w-10 h-10 rounded-2xl overflow-hidden bg-white dark:bg-[#1E2240] shadow-[0_6px_16px_-6px_rgba(94,79,245,0.42)] ring-1 ring-white/80 dark:ring-white/10 shrink-0 flex items-center justify-center">
              <img src="/studio-art/brand-logo.webp" alt="One-Shot Video Studio" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-[15px] tracking-tight text-[var(--text-primary)] leading-none">One-Shot</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#ECEAFE] dark:bg-white/10 text-[#5E4FF5] dark:text-[#C7D2FE] text-[10px] font-bold">
                  v3.0
                </span>
              </div>
              <div className="text-[11.5px] font-semibold text-[var(--text-muted)] leading-tight mt-0.5">Video Studio</div>
            </div>
          </div>

          {/* Primary Navigation with Framer Motion shared active pill */}
          <nav aria-label="Studio Navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.Icon;
              const active = nav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setNav(item.key)}
                  aria-current={active ? "page" : undefined}
                  className={`relative w-full min-h-[42px] px-3.5 rounded-xl flex items-center justify-between text-[13.5px] font-semibold transition-colors ${
                    active ? "text-white" : "text-[var(--text-secondary)] hover:bg-white/70 dark:hover:bg-white/8 hover:text-[var(--text-primary)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeNavPill"
                      transition={{ type: "spring", stiffness: 360, damping: 30 }}
                      className="absolute inset-0 rounded-xl studio-gradient"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5">
                    <Icon size={18} weight={active ? "fill" : "duotone"} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`relative z-10 px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                        active ? "bg-white/22 text-white" : "bg-white/90 dark:bg-white/10 text-[var(--text-muted)]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom 3D Glass Play-Prism Card (Nano Banana Art) + Local Daemon Anchor */}
        <div className="space-y-3">
          <div className="relative rounded-[20px] overflow-hidden p-4 text-white shadow-[0_18px_36px_-14px_rgba(79,70,229,0.55)]">
            <img
              src="/studio-art/sidebar-card.webp"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div
              className="absolute inset-0 bg-gradient-to-tr from-[#2E1E8A]/90 via-[#4338CA]/55 to-transparent"
              aria-hidden="true"
            />
            <div className="relative z-10 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/18 backdrop-blur-md text-[10px] font-bold uppercase tracking-wider">
                  <span className={`w-1.5 h-1.5 rounded-full ${sseConnected ? "bg-[#6EE7B7]" : "bg-[#FDE68A]"}`} />
                  {sseConnected ? "Studio Live" : "Syncing"}
                </span>
              </div>
              <div>
                <div className="text-[14px] font-extrabold leading-snug drop-shadow-xs">
                  Create more.
                  <br />
                  Faster with MCP.
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-semibold text-white/90">
                  <span className="px-1.5 py-0.5 rounded-md bg-black/22 backdrop-blur-sm">
                    HF {doctor?.hyperframes.installed ? `v${doctor.hyperframes.version ?? "ok"}` : "Off"}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-black/22 backdrop-blur-sm">
                    {doctor?.concat.installed ? "Concat ✓" : "FFmpeg"}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-black/22 backdrop-blur-sm">
                    {voiceStatus.online ? `${voices.length} Voices` : "Voice Off"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNav("mcp")}
                className="w-full h-8.5 rounded-full bg-white/95 hover:bg-white text-[#4338CA] text-[12px] font-bold shadow-sm transition-transform active:scale-[0.98]"
              >
                MCP Setup →
              </button>
            </div>
          </div>

          {/* Local Studio Operator Anchor (replaces static profile row) */}
          <button
            type="button"
            onClick={() => setNav("settings")}
            className="w-full px-2 py-2 rounded-2xl hover:bg-white/75 dark:hover:bg-white/8 flex items-center gap-2.5 text-left transition"
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#5E4FF5] to-[#0EA5E9] text-white font-extrabold text-[12px] flex items-center justify-center shrink-0 shadow-xs">
              OS
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-bold text-[var(--text-primary)] truncate">Local Factory</div>
              <div className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#5E4FF5] dark:text-[#C7D2FE]">
                <span className="px-1.5 py-0.5 rounded-md bg-[#ECEAFE] dark:bg-[#252A4A]">:17510 MCP</span>
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Right Main Area — Seamless Sky on top flowing into Frosted White Studio Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Seamless Luminous Sky Header + Hero Banner (Home) OR Compact Sky Header (other views) */}
        <div className="studio-sky-canvas relative overflow-hidden">
          {/* Floating Top Utility Row (NO harsh bottom border — floats right in the silk sky like the mockup!) */}
          <header className="relative z-20 px-6 pt-4 pb-2 flex items-center justify-end gap-3">
            <div className="relative w-full max-w-[300px]">
              <MagnifyingGlass
                size={16}
                weight="bold"
                className="text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (nav !== "home") setNav("home");
                }}
                placeholder="Search projects... (⌘ + K)"
                aria-label="Search projects"
                className="w-full h-9.5 pl-10 pr-4 rounded-full bg-white/78 dark:bg-[#1A1E36]/85 backdrop-blur-md border border-white/90 dark:border-white/12 text-[12.5px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] shadow-[0_6px_18px_-8px_rgba(79,70,229,0.18)] focus:bg-white dark:focus:bg-[#1E2340]"
              />
            </div>

            <button
              type="button"
              onClick={() => setNav("home")}
              aria-label="Live Studio Notifications"
              title={stats.renderingCount > 0 ? `${stats.renderingCount} đang render` : "Studio Live"}
              className="relative w-9.5 h-9.5 rounded-full bg-white/78 dark:bg-[#1A1E36]/85 backdrop-blur-md border border-white/90 dark:border-white/12 flex items-center justify-center text-[var(--text-secondary)] hover:bg-white transition shadow-2xs"
            >
              <Bell size={17} weight="duotone" />
              {stats.renderingCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#F43F5E] ring-2 ring-white" />
              )}
            </button>

            <span className="h-5 w-px bg-[var(--border-control)]/40" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label={dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
              title={dark ? "Light mode" : "Dark mode"}
              className="w-9.5 h-9.5 rounded-full bg-white/85 dark:bg-[#24294A] backdrop-blur-md border border-white/95 dark:border-white/18 flex items-center justify-center text-[#4B5074] dark:text-[#FDE047] hover:bg-white dark:hover:bg-[#2F3661] transition shadow-2xs"
            >
              {dark ? <Sun size={18} weight="fill" /> : <Moon size={18} weight="duotone" />}
            </button>
          </header>

          {/* Hero Section (Visible on Home — true 1:1 composition with centered Nano Banana 3D Clapperboard!) */}
          {nav === "home" && (
            <section className="relative px-6 pt-1 pb-6 min-h-[192px] flex items-center">
              {/* Centered Nano Banana 3D Glass Clapperboard + Crystal Filmstrip */}
              <div
                aria-hidden="true"
                className="pointer-events-none hidden lg:flex items-center justify-center absolute inset-y-0 left-[30%] right-[32%] overflow-visible"
              >
                <img
                  src="/studio-art/hero-clapper.webp"
                  alt=""
                  className="animate-hero-float hero-art-mask w-[440px] max-w-none object-contain select-none opacity-95 dark:opacity-70 mix-blend-multiply dark:mix-blend-lighten"
                />
              </div>

              <div className="relative z-10 w-full flex flex-col xl:flex-row xl:items-center justify-between gap-5">
                {/* Left Copy + CTAs */}
                <div className="space-y-2.5 max-w-[390px]">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 dark:bg-white/12 border border-white dark:border-white/12 text-[11.5px] font-bold text-[#5E4FF5] dark:text-[#C7D2FE] shadow-2xs">
                    <Sparkle size={13} weight="fill" />
                    AI-Powered Studio
                  </span>
                  <h1 className="text-[26px] font-extrabold tracking-[-0.025em] text-[var(--text-primary)] leading-[1.15]">
                    Turn Ideas into Stunning Videos
                  </h1>
                  <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-[350px]">
                    One-Shot Video Studio giúp Claude, Gemini & ChatGPT dựng video 9:16 đa phong cách và đổi giọng 1-click ngay trên máy.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <motion.button
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => {
                        setNewModalStyle(null);
                        setNewModalOpen(true);
                      }}
                      className="h-10 px-4.5 rounded-xl studio-gradient text-white text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus size={16} weight="bold" />
                      New Project
                    </motion.button>
                    <motion.button
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => setNav("styles")}
                      className="h-10 px-4 rounded-xl bg-white/88 dark:bg-white/10 hover:bg-white border border-white/95 dark:border-white/15 text-[var(--text-primary)] text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-[0_6px_18px_-8px_rgba(79,70,229,0.2)]"
                    >
                      <PlayCircle size={17} weight="duotone" className="text-[#5E4FF5]" />
                      Browse Styles ({readySamplesCount})
                    </motion.button>
                  </div>
                </div>

                {/* Right 3 Frosted-Glass KPI Cards with Colored Medallions & Gradient Sparklines */}
                <div className="grid grid-cols-3 gap-3 shrink-0">
                  <div className="studio-glass-kpi rounded-[18px] p-3.5 w-[142px] flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#6366F1] text-white flex items-center justify-center shadow-[0_4px_12px_-3px_rgba(99,102,241,0.55)]">
                        <Play size={13} weight="fill" className="ml-0.5" />
                      </div>
                      <span className="text-[10.5px] font-bold text-[#7C3AED] dark:text-[#C4B5FD] whitespace-nowrap">
                        {stats.renderingCount > 0 ? `${stats.renderingCount} live` : `${stats.completedCount} done`}
                      </span>
                    </div>
                    <div className="mt-2 text-[11px] font-semibold text-[var(--text-muted)] whitespace-nowrap">Total Projects</div>
                    <div className="mt-0.5 text-[22px] font-extrabold tabular-nums text-[var(--text-primary)] leading-none">
                      {stats.totalProjects}
                    </div>
                    <div className="mt-1.5">
                      <Sparkline id="spk-proj" color="#7C3AED" pathD="M 2 20 Q 22 18, 38 12 T 74 10 T 110 4" />
                    </div>
                  </div>

                  <div className="studio-glass-kpi rounded-[18px] p-3.5 w-[142px] flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#34D399] to-[#059669] text-white flex items-center justify-center shadow-[0_4px_12px_-3px_rgba(16,185,129,0.55)]">
                        <CheckCircle size={15} weight="fill" />
                      </div>
                      <span className="text-[10.5px] font-bold text-[#059669] dark:text-[#6EE7B7] whitespace-nowrap">-14 LUFS</span>
                    </div>
                    <div className="mt-2 text-[11px] font-semibold text-[var(--text-muted)] whitespace-nowrap">Success Rate</div>
                    <div className="mt-0.5 text-[22px] font-extrabold tabular-nums text-[var(--text-primary)] leading-none">
                      {stats.successRate.toFixed(1)}%
                    </div>
                    <div className="mt-1.5">
                      <Sparkline id="spk-ok" color="#10B981" pathD="M 2 18 Q 24 14, 42 15 T 78 8 T 110 5" />
                    </div>
                  </div>

                  <div className="studio-glass-kpi rounded-[18px] p-3.5 w-[142px] flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#60A5FA] to-[#2563EB] text-white flex items-center justify-center shadow-[0_4px_12px_-3px_rgba(37,99,235,0.5)]">
                        <Clock size={14} weight="fill" />
                      </div>
                      <span className="text-[10.5px] font-bold text-[#2563EB] dark:text-[#93C5FD] whitespace-nowrap">~3s swap</span>
                    </div>
                    <div className="mt-2 text-[11px] font-semibold text-[var(--text-muted)] whitespace-nowrap">Avg Render Time</div>
                    <div className="mt-0.5 text-[22px] font-extrabold tabular-nums text-[var(--text-primary)] leading-none">
                      {stats.avgRenderSeconds > 0 ? `${stats.avgRenderSeconds.toFixed(1)}s` : "—"}
                    </div>
                    <div className="mt-1.5">
                      <Sparkline id="spk-time" color="#3B82F6" pathD="M 2 14 Q 26 20, 48 12 T 82 14 T 110 6" />
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Seamless Floating Frosted Studio Workspace Sheet */}
        <main
          id="main-content"
          className="flex-1 min-w-0 bg-white/82 dark:bg-[#111426]/92 backdrop-blur-xl rounded-tl-[28px] border-t border-l border-white/90 dark:border-white/8 shadow-[0_-12px_36px_-18px_rgba(79,70,229,0.12)] px-6 py-5 flex flex-col xl:flex-row gap-5"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={nav}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="flex-1 min-w-0 space-y-4"
            >
              {nav === "home" && (
                <>
                  {/* Underline Filter Bar (matching mockup's crisp animated purple bottom underline!) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-1 border-b border-[var(--border-subtle)]">
                    <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filter projects by status">
                      {(
                        [
                          { id: "all", label: `All Projects (${stats.totalProjects})` },
                          { id: "rendering", label: `Rendering (${stats.renderingCount})` },
                          { id: "completed", label: `Completed (${stats.completedCount})` },
                          { id: "failed", label: `Failed (${stats.failedCount})` },
                        ] as const
                      ).map((t) => {
                        const active = statusFilter === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setStatusFilter(t.id)}
                            className={`relative h-9 px-3.5 text-[13px] font-bold transition-colors ${
                              active ? "text-[#5E4FF5] dark:text-[#A5B4FC]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {t.label}
                            {active && (
                              <motion.span
                                layoutId="statusTabUnderline"
                                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                                className="absolute left-2 right-2 -bottom-[5px] h-[2.5px] rounded-full bg-gradient-to-r from-[#5E4FF5] to-[#8B5CF6]"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 pb-1">
                      <select
                        aria-label="Filter by AI Client"
                        value={clientFilter}
                        onChange={(e) => setClientFilter(e.target.value)}
                        className="h-8.5 px-3 rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#191D36] text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        <option value="all">All Clients</option>
                        <option value="claude">Claude</option>
                        <option value="gemini">Gemini</option>
                        <option value="chatgpt">ChatGPT</option>
                        <option value="ui">Studio UI</option>
                      </select>
                      <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#191D36] p-0.5">
                        <button
                          type="button"
                          onClick={() => setViewMode("list")}
                          aria-label="List view"
                          className={`w-7.5 h-7.5 rounded-lg flex items-center justify-center transition ${
                            viewMode === "list"
                              ? "studio-gradient text-white"
                              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <ListBullets size={16} weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode("grid")}
                          aria-label="Grid view"
                          className={`w-7.5 h-7.5 rounded-lg flex items-center justify-center transition ${
                            viewMode === "grid"
                              ? "studio-gradient text-white"
                              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <SquaresFour size={16} weight="fill" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Project Rows — Horizontal Pro Video Factory Cards */}
                  {filteredProjects.length === 0 ? (
                    <div className="studio-card rounded-[20px] p-10 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-[#EFEFFE] dark:bg-[#252A4A] text-[#5E4FF5] dark:text-[#C7D2FE] mx-auto flex items-center justify-center">
                        <FilmSlate size={24} weight="duotone" />
                      </div>
                      <h2 className="text-[16px] font-bold text-[var(--text-primary)]">Chưa có project nào khớp bộ lọc</h2>
                      <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
                        Tạo project mới trực tiếp từ nút <strong>+ New Project</strong>, hoặc gọi MCP từ Claude / Gemini / ChatGPT để dựng tự động và hiện kết quả tại đây.
                      </p>
                    </div>
                  ) : (
                    <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 gap-3.5" : "space-y-3"}>
                      {filteredProjects.map((project, idx) => {
                        const selected = activeProject?.id === project.id;
                        const primaryVariant = project.variants.find((v) => v.status === "done") ?? project.variants[0];
                        const isRendering = project.status === "running" || project.status === "rendering" || project.status === "queued";
                        const isFailed = project.status === "failed";
                        const isDone = project.status === "done" || project.status === "completed" || project.status === "partial";
                        const overallPct = Math.max(
                          10,
                          Math.round((project.stages.voice + project.stages.visual + project.stages.mix + project.stages.qc) / 4),
                        );

                        return (
                          <motion.article
                            key={project.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.24, delay: Math.min(idx * 0.04, 0.2) }}
                            onClick={() => setSelectedProjectId(project.id)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedProjectId(project.id);
                              }
                            }}
                            className={`group studio-card rounded-[20px] p-3.5 transition-all cursor-pointer hover:-translate-y-0.5 ${
                              selected ? "!border-[#5E4FF5]/55 ring-4 ring-[#5E4FF5]/10" : "hover:border-[#5E4FF5]/30"
                            }`}
                          >
                            <div className="flex flex-col gap-3">
                              {/* Main Row: Thumbnail + Meta + Inline Stepper (2xl) + Action Stack */}
                              <div className="flex items-center gap-3.5 min-w-0">
                                {/* 9:16 Vertical Cover Thumbnail with frosted glass play button */}
                                <div className="w-[58px] h-[96px] shrink-0 rounded-[14px] overflow-hidden bg-[#171A31] relative shadow-sm">
                                  {primaryVariant?.urls.cover ? (
                                    <img
                                      src={primaryVariant.urls.cover}
                                      alt={project.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <div className="w-full h-full bg-gradient-to-b from-[#4F46E5] to-[#171A31] flex items-center justify-center">
                                      <VideoCamera size={20} weight="duotone" className="text-white/80" />
                                    </div>
                                  )}
                                  <div className="absolute inset-0 bg-black/15 flex items-center justify-center">
                                    <span className="w-7 h-7 rounded-full bg-white/85 backdrop-blur-sm text-[#312E81] flex items-center justify-center shadow">
                                      <Play size={12} weight="fill" className="ml-0.5" />
                                    </span>
                                  </div>
                                </div>

                                {/* Center Info */}
                                <div className="flex-1 min-w-0 space-y-1">
                                  <StudioClientBadge client={project.clientTag} />
                                  <h3 className="text-[15px] font-extrabold text-[var(--text-primary)] leading-snug truncate">
                                    {project.name}
                                  </h3>
                                  <div className="flex items-center gap-2 text-[11.5px] font-medium text-[var(--text-muted)]">
                                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                      <CalendarBlank size={13} weight="duotone" />
                                      {formatDatePretty(project.updatedAt)}
                                    </span>
                                    <span>·</span>
                                    <span className="whitespace-nowrap">{project.variants.length} variants</span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    <span className="px-2.5 py-0.5 rounded-full bg-[#EEEFFE] dark:bg-[#252A4A] text-[#4338CA] dark:text-[#C7D2FE] text-[10.5px] font-bold">
                                      9:16 Vertical
                                    </span>
                                    {project.tags.slice(0, 3).map((tag) => (
                                      <span
                                        key={tag}
                                        className="px-2.5 py-0.5 rounded-full bg-[#F3F4FB] dark:bg-[#222744] text-[var(--text-secondary)] text-[10.5px] font-semibold"
                                      >
                                        {tag}
                                      </span>
                                    ))}
                                  </div>
                                </div>

                                {/* Inline Pipeline Stepper on Ultra-Wide (>= 1536px) */}
                                {viewMode === "list" && (
                                  <div className="hidden 2xl:block w-[278px] shrink-0 px-1">
                                    <PipelineStepper stages={project.stages} isRunning={isRendering} compact />
                                  </div>
                                )}

                                {/* Right 3-Tier Action Stack (exact mockup rhythm!) */}
                                <div className="shrink-0 w-[130px] flex flex-col gap-1.5">
                                  {isRendering && (
                                    <div className="rounded-2xl bg-[#EEF2FF] dark:bg-[#1E2448] border border-[#C7D2FE]/60 dark:border-[#3730A3] px-3 py-3 text-center space-y-1.5">
                                      <Waveform size={20} weight="duotone" className="mx-auto text-[#5E4FF5] animate-pulse" />
                                      <div className="text-[11.5px] font-bold text-[#3730A3] dark:text-[#C7D2FE]">Rendering...</div>
                                      <div className="h-1.5 rounded-full bg-white/90 dark:bg-black/30 overflow-hidden">
                                        <div
                                          className="h-full bg-gradient-to-r from-[#5E4FF5] to-[#8B5CF6] rounded-full step-shimmer"
                                          style={{ width: `${overallPct}%` }}
                                        />
                                      </div>
                                    </div>
                                  )}

                                  {isDone && (
                                    <>
                                      <div className="h-7.5 px-2.5 rounded-xl bg-[#E6F7EE] dark:bg-[#064E3B]/75 text-[#0B6B43] dark:text-[#6EE7B7] text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5">
                                        <CheckCircle size={15} weight="fill" />
                                        Completed
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedProjectId(project.id);
                                        }}
                                        className="h-7.5 px-2.5 rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#1C213D] hover:bg-[#F3F4FC] text-[11.5px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition"
                                      >
                                        <PlayCircle size={14} weight="duotone" className="text-[#5E4FF5]" />
                                        View Result
                                      </button>
                                      <div className="flex items-center gap-1">
                                        {primaryVariant?.urls.finalFull && (
                                          <a
                                            href={primaryVariant.urls.finalFull}
                                            download
                                            onClick={(e) => e.stopPropagation()}
                                            className="flex-1 h-7.5 px-2 rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#1C213D] hover:bg-[#F3F4FC] text-[11.5px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1 transition"
                                          >
                                            <DownloadSimple size={14} weight="bold" className="text-[#5E4FF5]" />
                                            Download
                                          </a>
                                        )}
                                        <button
                                          type="button"
                                          onClick={(e) => handleDeleteProject(e, project)}
                                          aria-label={`Xoá project ${project.name}`}
                                          className="w-7.5 h-7.5 rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#1C213D] hover:bg-[#FEE2E2] hover:border-[#FCA5A5] text-[var(--text-muted)] hover:text-[#B91C1C] flex items-center justify-center transition"
                                        >
                                          <Trash size={13} weight="duotone" />
                                        </button>
                                      </div>
                                    </>
                                  )}

                                  {isFailed && (
                                    <>
                                      <div className="h-8 px-2.5 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5">
                                        <XCircle size={15} weight="fill" />
                                        Failed
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => handleDeleteProject(e, project)}
                                        aria-label={`Xoá project ${project.name}`}
                                        className="h-8 px-2.5 rounded-xl bg-[#FEE2E2]/60 hover:bg-[#FEE2E2] text-[#B91C1C] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1"
                                      >
                                        <Trash size={14} weight="duotone" />
                                        Xoá
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Animated 4-Step Pipeline Connector Bar on < 1536px (zero overflow guaranteed!) */}
                              {viewMode === "list" && (
                                <div className="2xl:hidden pt-3 border-t border-[var(--border-subtle)] px-2">
                                  <PipelineStepper stages={project.stages} isRunning={isRendering} />
                                </div>
                              )}
                            </div>
                          </motion.article>
                        );
                      })}
                    </div>
                  )}

                  {/* Live Activity · Real-time Dark Terminal with Glowing Purple Equalizer */}
                  <section className="pt-1 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
                      <div className="flex items-center gap-2.5">
                        <Waveform size={18} weight="duotone" className="text-[#5E4FF5]" />
                        <span className="text-[14px] font-extrabold text-[var(--text-primary)]">Live Activity</span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E6F7EE] dark:bg-[#064E3B]/75 text-[#0B6B43] dark:text-[#6EE7B7] text-[11px] font-bold">
                          <span className={`w-1.5 h-1.5 rounded-full ${sseConnected ? "bg-[#10B981] animate-pulse" : "bg-[#F59E0B]"}`} />
                          Real-time
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoScroll}
                          onClick={() => setAutoScroll((v) => !v)}
                          className="inline-flex items-center gap-2 text-[12px] font-semibold text-[var(--text-secondary)]"
                        >
                          <span>Auto-scroll</span>
                          <span
                            className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                              autoScroll ? "bg-[#5E4FF5] justify-end" : "bg-[#D5D9EC] dark:bg-[#2D3354] justify-start"
                            }`}
                          >
                            <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearLogs}
                          className="h-8 px-3 rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-[#191D36] hover:bg-[var(--bg-subtle)] text-[11.5px] font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1.5 transition"
                        >
                          <Trash size={13} weight="duotone" />
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="rounded-[18px] bg-gradient-to-r from-[#222645] via-[#1A1D36] to-[#15182C] p-4 flex items-center gap-4 shadow-[0_14px_30px_-14px_rgba(20,22,44,0.65)]">
                      {/* Iconic Glowing Purple Audio-Spectrum Equalizer */}
                      <div className="hidden sm:flex items-end gap-1.5 h-14 px-2.5 shrink-0" aria-hidden="true">
                        {[
                          { h: "h-7", delay: "0s" },
                          { h: "h-12", delay: "0.22s" },
                          { h: "h-9", delay: "0.48s" },
                          { h: "h-14", delay: "0.14s" },
                          { h: "h-8", delay: "0.36s" },
                        ].map((b, idx) => (
                          <span
                            key={idx}
                            style={{ animationDelay: b.delay }}
                            className={`eq-bar w-2 ${b.h} rounded-full bg-gradient-to-t from-[#5E4FF5] via-[#818CF8] to-[#A78BFA] shadow-[0_0_14px_rgba(129,140,248,0.6)]`}
                          />
                        ))}
                      </div>

                      <div
                        ref={logContainerRef}
                        role="log"
                        aria-live="off"
                        aria-label="Live Studio Activity Logs"
                        onScroll={() => {
                          const el = logContainerRef.current;
                          if (!el) return;
                          const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
                          if (!nearBottom && autoScroll) setAutoScroll(false);
                        }}
                        className="flex-1 min-w-0 font-mono text-[12px] h-[126px] overflow-y-auto space-y-1.5 pr-1"
                      >
                        {logs.length === 0 ? (
                          <div className="text-[#A5B4FC]">
                            [{formatLogTime(Date.now())}] <span className="text-[#60A5FA] font-bold">INFO</span> Studio daemon sẵn sàng tại http://127.0.0.1:17510 · MCP endpoint /mcp đang lắng nghe...
                          </div>
                        ) : (
                          logs.map((row) => {
                            const lvl = (row.level || "info").toUpperCase();
                            const lvlColor =
                              lvl === "SUCCESS"
                                ? "text-[#34D399]"
                                : lvl === "ERROR"
                                  ? "text-[#F87171]"
                                  : lvl === "WARN"
                                    ? "text-[#FBBF24]"
                                    : "text-[#60A5FA]";
                            return (
                              <div key={row.seq} className="leading-relaxed break-words">
                                <span className="text-[#7C85AE]">[{formatLogTime(row.created_at)}]</span>{" "}
                                <span className={`font-bold ${lvlColor}`}>{lvl.padEnd(7, " ")}</span>{" "}
                                <span className="text-[#E9ECFF]">{row.message}</span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </section>
                </>
              )}

              {nav === "styles" && (
                <StyleLibraryView
                  styles={styles}
                  onRefresh={fetchStyles}
                  onUseStyle={(styleId) => {
                    setNewModalStyle(styleId);
                    setNewModalOpen(true);
                  }}
                />
              )}

              {nav === "voices" && (
                <VoiceStudioView
                  voices={voices}
                  online={voiceStatus.online}
                  url={voiceStatus.url}
                  onRefresh={() => {
                    fetchVoices();
                    fetchDoctor();
                  }}
                />
              )}

              {nav === "mcp" && <McpConnectionsView doctor={doctor} />}

              {nav === "settings" && (
                <div className="space-y-5 max-w-3xl">
                  <div>
                    <h1 className="text-[20px] font-extrabold text-[var(--text-primary)]">Studio Settings & Local Engines</h1>
                    <p className="text-[13px] text-[var(--text-muted)]">
                      Thông tin công xưởng dựng video cục bộ (Node.js, HyperFrames Pro, Remotion, Concat.app và Voice Studio).
                    </p>
                  </div>
                  <div className="studio-card rounded-[22px] p-5 space-y-3 text-[13px]">
                    <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                      <span className="text-[var(--text-muted)]">Studio Daemon URL</span>
                      <code className="font-mono text-[#5E4FF5] font-semibold">{doctor?.studioUrl ?? "http://127.0.0.1:17510"}</code>
                    </div>
                    <div className="flex justify-between items-start gap-4 py-2 border-b border-[var(--border-subtle)]">
                      <span className="text-[var(--text-muted)]">Mạng LAN (Team Access)</span>
                      {doctor?.lanEnabled && doctor.lanUrls && doctor.lanUrls.length > 0 ? (
                        <div className="text-right space-y-1">
                          {doctor.lanUrls.map((u) => (
                            <div key={u}>
                              <code className="font-mono text-[#059669] font-bold">{u}</code>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[var(--text-muted)]">Chỉ máy cục bộ (chạy <code className="font-mono">npm run studio:lan</code> để mở LAN)</span>
                      )}
                    </div>
                    <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                      <span className="text-[var(--text-muted)]">Node.js Runtime</span>
                      <code className="font-mono">{doctor?.nodeVersion ?? "v22+"}</code>
                    </div>
                    <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                      <span className="text-[var(--text-muted)]">HyperFrames Pro Engine</span>
                      <span className="font-bold text-[#059669]">
                        {doctor?.hyperframes.installed ? `Installed (v${doctor.hyperframes.version ?? "?"})` : "Not installed"}
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                      <span className="text-[var(--text-muted)]">Concat Assembly</span>
                      <code className="font-mono text-[12px]">{doctor?.concat.path ?? "FFmpeg fallback"}</code>
                    </div>
                    <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                      <span className="text-[var(--text-muted)]">Voice Studio Endpoint</span>
                      <code className="font-mono text-[12px]">{doctor?.voiceStudio.url ?? voiceStatus.url}</code>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-[var(--text-muted)]">Built-in + Custom Styles</span>
                      <span className="font-bold">
                        {doctor?.remotion.builtinStylesCount ?? 10} built-in · {doctor?.remotion.customStylesCount ?? 0} custom
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Right Pinned Project Preview & Quick Actions (Home) */}
          {nav === "home" && (
            <div className="w-full xl:w-[356px] shrink-0 xl:border-l xl:border-[var(--border-subtle)] xl:pl-5">
              <ProjectInspector
                project={activeProject}
                selectedVariantId={selectedVariantId}
                onSelectVariant={setSelectedVariantId}
                onOpenVoiceSwap={(v) => setSwapVariant(v)}
                onToggleApprove={handleToggleApprove}
                onOpenConcat={handleOpenConcat}
                onAnnounce={announce}
              />
            </div>
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <VoiceSwapDrawer
        variant={swapVariant}
        voices={voices}
        voiceStudioOnline={voiceStatus.online}
        onClose={() => setSwapVariant(null)}
        onSubmitted={() => {
          announce("Đã gửi lệnh đổi giọng, đang xử lý trong hàng đợi.");
          fetchProjects();
        }}
      />

      <NewProjectModal
        key={newModalOpen ? `open-${newModalStyle ?? "default"}` : "closed"}
        open={newModalOpen}
        styles={styles}
        voices={voices}
        initialStyleId={newModalStyle}
        onClose={() => setNewModalOpen(false)}
        onCreated={(projectId) => {
          setNav("home");
          setSelectedProjectId(projectId);
          announce("Đã tạo project mới và bắt đầu render.");
          fetchProjects();
        }}
      />
    </div>
  );
};
