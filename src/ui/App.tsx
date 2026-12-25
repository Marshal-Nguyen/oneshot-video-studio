import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  Film,
  Home,
  LayoutGrid,
  Link2,
  List,
  Mic,
  Moon,
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  Video,
  Wand2,
  XCircle,
} from "lucide-react";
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
import { StyleLibraryView } from "./views/StyleLibraryView";
import { VoiceStudioView } from "./views/VoiceStudioView";
import { McpConnectionsView } from "./views/McpConnectionsView";

type NavKey = "home" | "styles" | "voices" | "mcp" | "settings";
type StatusFilter = "all" | "rendering" | "completed" | "failed";

const CLIENT_META: Record<ProjectDto["clientTag"], { label: string; bg: string; text: string; dot: string }> = {
  claude: { label: "Claude", bg: "bg-[#F3E8FF] dark:bg-[#2E1065]", text: "text-[#6D28D9] dark:text-[#DDD6FE]", dot: "bg-[#7C3AED]" },
  gemini: { label: "Gemini", bg: "bg-[#E0F2FE] dark:bg-[#0C4A6E]", text: "text-[#0369A1] dark:text-[#BAE6FD]", dot: "bg-[#0284C7]" },
  chatgpt: { label: "ChatGPT", bg: "bg-[#DCFCE7] dark:bg-[#064E3B]", text: "text-[#15803D] dark:text-[#A7F3D0]", dot: "bg-[#16A34A]" },
  ui: { label: "Studio UI", bg: "bg-[#EFEFFE] dark:bg-[#1E1B4B]", text: "text-[#4338CA] dark:text-[#C7D2FE]", dot: "bg-[#4F46E5]" },
  cli: { label: "CLI", bg: "bg-[#F1F5F9] dark:bg-[#1E293B]", text: "text-[#475569] dark:text-[#CBD5E1]", dot: "bg-[#64748B]" },
};

function formatDateShort(ts: number): string {
  try {
    return new Date(ts).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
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

function StageStep({
  label,
  pct,
  icon: Icon,
  isRunning,
}: {
  label: string;
  pct: number;
  icon: React.ComponentType<{ className?: string }>;
  isRunning: boolean;
}) {
  const done = pct >= 100;
  const active = !done && pct > 0;
  return (
    <div className="flex flex-col items-center gap-1 min-w-[54px]">
      <div
        className={`w-7 h-7 rounded-full flex items-center justify-center border transition-all ${
          done
            ? "bg-[#E6F6EE] text-[#0B6B43] border-[#86EFAC] dark:bg-[#064E3B] dark:text-[#6EE7B7] dark:border-[#059669]"
            : active && isRunning
              ? "bg-[#E7F0FE] text-[#1D4ED8] border-[#60A5FA] ring-2 ring-[#3B82F6]/25 dark:bg-[#1E3A8A] dark:text-[#93C5FD]"
              : "bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-subtle)]"
        }`}
      >
        {done ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Icon className="w-3.5 h-3.5" />}
      </div>
      <span className="text-[11px] font-medium text-[var(--text-secondary)] leading-none">{label}</span>
      <div className="w-11 h-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            done ? "bg-[#0B6B43] dark:bg-[#34D399]" : active ? "bg-[#4F46E5]" : "bg-transparent"
          }`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
      <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)] leading-none">
        {done ? "100%" : active ? `${pct}%` : "Wait"}
      </span>
    </div>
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

  // Real-time SSE bus (server emits named events: log, job_updated, project_updated, variant_updated, style_updated)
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
        // ignore malformed log event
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

  // Auto-scroll Live Activity terminal unless user disabled or scrolled up
  useEffect(() => {
    if (!autoScroll || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [logs, autoScroll]);

  // Cmd/Ctrl+K shortcut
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

  // Sync selected variant when switching project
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

  const navItems: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }> = [
    { key: "home", label: "Home", icon: Home, badge: stats.renderingCount > 0 ? String(stats.renderingCount) : undefined },
    { key: "styles", label: "Style Library", icon: LayoutGrid, badge: `${readySamplesCount}/${styles.length || 10}` },
    { key: "voices", label: "Voice Studio", icon: Mic, badge: voiceStatus.online ? `${voices.length}` : "Off" },
    { key: "mcp", label: "MCP Connections", icon: Link2 },
    { key: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Skip link for keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#4F46E5] focus:text-white focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Polite milestone announcer for screen readers */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Left Sidebar (232px) */}
      <aside className="w-[232px] shrink-0 bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col justify-between p-4 sticky top-0 h-screen">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#6D28D9] text-white flex items-center justify-center shadow-sm">
              <Play className="w-4 h-4 fill-white ml-0.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-[15px] tracking-tight text-[var(--text-primary)]">One-Shot</span>
                <span className="px-1.5 py-0.5 rounded-md bg-[#EFEFFE] dark:bg-[#1E1B4B] text-[#4338CA] dark:text-[#C7D2FE] text-[10px] font-bold">
                  v3.0
                </span>
              </div>
              <div className="text-[11px] font-medium text-[var(--text-muted)] leading-tight">Video Studio</div>
            </div>
          </div>

          {/* Primary Nav */}
          <nav aria-label="Studio Navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = nav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setNav(item.key)}
                  aria-current={active ? "page" : undefined}
                  className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between text-[13.5px] font-semibold transition-all ${
                    active
                      ? "bg-gradient-to-r from-[#4F46E5] to-[#6D28D9] text-white shadow-sm"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/80 hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)]"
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

        {/* Bottom Local Studio Engine Status Card (replaces fake SaaS promo) */}
        <div className="space-y-3">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 shadow-[var(--shadow-card)] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#4F46E5]" />
                Local Engines
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[10.5px] font-semibold ${
                  sseConnected ? "text-[#0B6B43] dark:text-[#34D399]" : "text-[#92400E]"
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${sseConnected ? "bg-[#10B981]" : "bg-[#F59E0B]"}`} />
                {sseConnected ? "Live" : "Sync"}
              </span>
            </div>

            <div className="space-y-1.5 text-[11.5px]">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">HyperFrames Pro</span>
                <span className={doctor?.hyperframes.installed ? "font-semibold text-[#0B6B43] dark:text-[#34D399]" : "text-[#B91C1C]"}>
                  {doctor?.hyperframes.installed ? `v${doctor.hyperframes.version ?? "ok"}` : "Off"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Voice Studio</span>
                <span className={voiceStatus.online ? "font-semibold text-[#0B6B43] dark:text-[#34D399]" : "text-[#92400E]"}>
                  {voiceStatus.online ? `${voices.length} voices` : "Offline"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Concat.app</span>
                <span className={doctor?.concat.installed ? "font-semibold text-[#0B6B43] dark:text-[#34D399]" : "text-[var(--text-muted)]"}>
                  {doctor?.concat.installed ? "Ready" : "FFmpeg"}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNav("mcp")}
              className="w-full h-8 rounded-lg bg-[#EFEFFE] hover:bg-[#E0E7FF] dark:bg-[#1E1B4B] dark:hover:bg-[#312E81] text-[#4338CA] dark:text-[#C7D2FE] text-[11.5px] font-semibold transition-colors"
            >
              MCP · 127.0.0.1:17510
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column + Optional Right Inspector */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Bar */}
        <header className="h-[60px] px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (nav !== "home") setNav("home");
              }}
              placeholder="Tìm project, sản phẩm hoặc style... (⌘K)"
              aria-label="Search projects"
              className="w-full h-9 pl-10 pr-12 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[#4F46E5]"
            />
            <kbd className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-muted)]">
              ⌘K
            </kbd>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setNewModalStyle(null);
                setNewModalOpen(true);
              }}
              className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#6D28D9] hover:from-[#4338CA] hover:to-[#5B21B6] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label={dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
              title={dark ? "Light mode" : "Dark mode"}
              className="w-9 h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-secondary)]"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Body Content */}
        <main id="main-content" className="flex-1 min-w-0 flex flex-col xl:flex-row">
          {/* Center Workspace */}
          <div className="flex-1 min-w-0 p-6 space-y-5">
            {nav === "home" && (
              <>
                {/* Compact Luminous Studio Header + 3 Real KPI Cards */}
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br from-[#FFFFFF] via-[#F4F3FF] to-[#EDE9FE] dark:from-[#16192C] dark:via-[#1B1D36] dark:to-[#221D42] p-5 shadow-[var(--shadow-card)]">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-2 max-w-md">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#1E1B4B] border border-[#C7D2FE] dark:border-[#3730A3] text-[11px] font-bold text-[#4338CA] dark:text-[#C7D2FE]">
                        <Sparkles className="w-3 h-3" />
                        Universal MCP · Local Video Studio
                      </span>
                      <h1 className="text-[22px] font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
                        One-Shot to Multi-Style Organic Reels
                      </h1>
                      <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                        Kết nối Claude, Gemini hoặc ChatGPT qua MCP để dựng video, tạo thoại & đổi giọng 1-click ngay trên máy.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setNewModalStyle(null);
                            setNewModalOpen(true);
                          }}
                          className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#6D28D9] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 shadow-sm"
                        >
                          <Plus className="w-4 h-4" />
                          Tạo Project mới
                        </button>
                        <button
                          type="button"
                          onClick={() => setNav("styles")}
                          className="h-9 px-3.5 rounded-xl bg-white/90 dark:bg-[#1E223A] hover:bg-white border border-[var(--border-control)] text-[var(--text-primary)] text-[12.5px] font-semibold inline-flex items-center gap-1.5"
                        >
                          <Film className="w-3.5 h-3.5 text-[#4F46E5]" />
                          Style Library ({readySamplesCount})
                        </button>
                      </div>
                    </div>

                    {/* 3 Live KPI Cards */}
                    <div className="grid grid-cols-3 gap-3 shrink-0">
                      <div className="rounded-xl bg-[var(--bg-surface)]/95 border border-[var(--border-subtle)] p-3.5 min-w-[128px] shadow-xs">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                          <span className="w-5 h-5 rounded-full bg-[#EFEFFE] dark:bg-[#1E1B4B] text-[#4338CA] dark:text-[#C7D2FE] flex items-center justify-center">
                            <Video className="w-3 h-3" />
                          </span>
                          Projects
                        </div>
                        <div className="mt-2 text-[22px] font-extrabold tabular-nums text-[var(--text-primary)] leading-none">
                          {stats.totalProjects}
                        </div>
                        <div className="mt-1 text-[10.5px] font-medium text-[#0B6B43] dark:text-[#34D399]">
                          {stats.renderingCount > 0 ? `${stats.renderingCount} đang render` : `${stats.completedCount} hoàn thành`}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[var(--bg-surface)]/95 border border-[var(--border-subtle)] p-3.5 min-w-[128px] shadow-xs">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                          <span className="w-5 h-5 rounded-full bg-[#E6F6EE] dark:bg-[#064E3B] text-[#0B6B43] dark:text-[#6EE7B7] flex items-center justify-center">
                            <TrendingUp className="w-3 h-3" />
                          </span>
                          Success
                        </div>
                        <div className="mt-2 text-[22px] font-extrabold tabular-nums text-[var(--text-primary)] leading-none">
                          {stats.successRate.toFixed(1)}%
                        </div>
                        <div className="mt-1 text-[10.5px] font-medium text-[var(--text-muted)]">QC -14 LUFS</div>
                      </div>

                      <div className="rounded-xl bg-[var(--bg-surface)]/95 border border-[var(--border-subtle)] p-3.5 min-w-[128px] shadow-xs">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                          <span className="w-5 h-5 rounded-full bg-[#E7F0FE] dark:bg-[#1E3A8A] text-[#1D4ED8] dark:text-[#93C5FD] flex items-center justify-center">
                            <Clock className="w-3 h-3" />
                          </span>
                          Avg Time
                        </div>
                        <div className="mt-2 text-[22px] font-extrabold tabular-nums text-[var(--text-primary)] leading-none">
                          {stats.avgRenderSeconds > 0 ? `${stats.avgRenderSeconds.toFixed(1)}s` : "—"}
                        </div>
                        <div className="mt-1 text-[10.5px] font-medium text-[var(--text-muted)]">Voice Swap ~3s</div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter projects by status">
                    {(
                      [
                        { id: "all", label: `All Projects (${stats.totalProjects})` },
                        { id: "rendering", label: `Rendering (${stats.renderingCount})` },
                        { id: "completed", label: `Completed (${stats.completedCount})` },
                        { id: "failed", label: `Failed (${stats.failedCount})` },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={statusFilter === t.id}
                        onClick={() => setStatusFilter(t.id)}
                        className={`h-9 px-3.5 rounded-xl text-[12.5px] font-semibold transition-colors ${
                          statusFilter === t.id
                            ? "bg-[var(--bg-surface)] text-[#4338CA] dark:text-[#C7D2FE] border border-[#C7D2FE] dark:border-[#4338CA] shadow-xs"
                            : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/70"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Filter by AI Client"
                      value={clientFilter}
                      onChange={(e) => setClientFilter(e.target.value)}
                      className="h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-secondary)]"
                    >
                      <option value="all">All Clients</option>
                      <option value="claude">Claude</option>
                      <option value="gemini">Gemini</option>
                      <option value="chatgpt">ChatGPT</option>
                      <option value="ui">Studio UI</option>
                    </select>
                    <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode("list")}
                        aria-label="List view"
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          viewMode === "list" ? "bg-[#EFEFFE] dark:bg-[#1E1B4B] text-[#4338CA] dark:text-[#C7D2FE]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        <List className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("grid")}
                        aria-label="Grid view"
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          viewMode === "grid" ? "bg-[#EFEFFE] dark:bg-[#1E1B4B] text-[#4338CA] dark:text-[#C7D2FE]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        <LayoutGrid className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Project List / Grid */}
                {filteredProjects.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#EFEFFE] dark:bg-[#1E1B4B] text-[#4338CA] dark:text-[#C7D2FE] mx-auto flex items-center justify-center">
                      <Film className="w-6 h-6" />
                    </div>
                    <h2 className="text-[16px] font-bold text-[var(--text-primary)]">Chưa có project nào khớp bộ lọc</h2>
                    <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
                      Tạo project mới trực tiếp từ nút <strong>+ New Project</strong>, hoặc ra lệnh cho Claude / Gemini / ChatGPT qua MCP để hệ thống tự dựng và hiện kết quả ở đây.
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setNewModalStyle(null);
                          setNewModalOpen(true);
                        }}
                        className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#6D28D9] text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4" />
                        Tạo Project đầu tiên
                      </button>
                      <button
                        type="button"
                        onClick={() => setNav("mcp")}
                        className="h-10 px-4 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] text-[13px] font-semibold"
                      >
                        Xem hướng dẫn MCP
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 gap-3.5" : "space-y-3"}>
                    {filteredProjects.map((project) => {
                      const selected = activeProject?.id === project.id;
                      const client = CLIENT_META[project.clientTag] ?? CLIENT_META.ui;
                      const primaryVariant = project.variants.find((v) => v.status === "done") ?? project.variants[0];
                      const isRendering = project.status === "running" || project.status === "rendering" || project.status === "queued";
                      const isFailed = project.status === "failed";
                      const isDone = project.status === "done" || project.status === "completed" || project.status === "partial";

                      return (
                        <article
                          key={project.id}
                          onClick={() => setSelectedProjectId(project.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedProjectId(project.id);
                            }
                          }}
                          className={`group rounded-2xl border bg-[var(--bg-surface)] p-4 transition-all cursor-pointer shadow-[var(--shadow-card)] ${
                            selected
                              ? "border-[#4F46E5] ring-2 ring-[#4F46E5]/15"
                              : "border-[var(--border-subtle)] hover:border-[var(--border-control)]"
                          }`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-start gap-3.5 min-w-0">
                              {/* True 9:16 Vertical Thumbnail */}
                              <div className="w-[50px] h-[88px] shrink-0 rounded-xl overflow-hidden bg-[#141626] relative border border-[var(--border-subtle)]">
                                {primaryVariant?.urls.cover ? (
                                  <img
                                    src={primaryVariant.urls.cover}
                                    alt={project.name}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="w-full h-full bg-gradient-to-b from-[#312E81] to-[#141626] flex items-center justify-center">
                                    <Film className="w-5 h-5 text-white/70" />
                                  </div>
                                )}
                                <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                                  <span className="w-6 h-6 rounded-full bg-white/90 text-[#1E1B4B] flex items-center justify-center shadow-sm">
                                    <Play className="w-3 h-3 fill-current ml-0.5" />
                                  </span>
                                </div>
                              </div>

                              {/* Center Meta */}
                              <div className="flex-1 min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${client.bg} ${client.text}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${client.dot}`} />
                                    {client.label}
                                  </span>
                                  <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                                    {formatDateShort(project.updatedAt)} · {project.variants.length} variants
                                  </span>
                                </div>
                                <h3 className="text-[15px] font-bold text-[var(--text-primary)] leading-snug line-clamp-1">
                                  {project.name}
                                </h3>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded-md bg-[#EFEFFE] dark:bg-[#1E1B4B] text-[#4338CA] dark:text-[#C7D2FE] text-[10.5px] font-semibold">
                                    9:16 Vertical
                                  </span>
                                  {project.tags.slice(0, 3).map((tag) => (
                                    <span
                                      key={tag}
                                      className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[10.5px] font-medium"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              {/* Right Status & Quick Actions */}
                              <div className="shrink-0 flex flex-col items-end justify-center gap-1.5">
                                {isRendering && (
                                  <div className="w-[122px] rounded-xl bg-[#E7F0FE] dark:bg-[#1E3A8A]/40 border border-[#93C5FD] dark:border-[#1D4ED8] px-3 py-2 text-center">
                                    <div className="text-[11.5px] font-bold text-[#1D4ED8] dark:text-[#93C5FD]">Rendering...</div>
                                    <div className="mt-1.5 h-1.5 rounded-full bg-white/80 dark:bg-black/30 overflow-hidden">
                                      <div
                                        className="h-full bg-[#4F46E5] rounded-full transition-all duration-300"
                                        style={{
                                          width: `${Math.max(
                                            12,
                                            Math.round(
                                              (project.stages.voice + project.stages.visual + project.stages.mix + project.stages.qc) / 4,
                                            ),
                                          )}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                )}
                                {isDone && (
                                  <>
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E6F6EE] dark:bg-[#064E3B] text-[#0B6B43] dark:text-[#6EE7B7] text-[11.5px] font-bold whitespace-nowrap">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Completed
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {primaryVariant?.urls.finalFull && (
                                        <a
                                          href={primaryVariant.urls.finalFull}
                                          download
                                          onClick={(e) => e.stopPropagation()}
                                          className="h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[11.5px] font-semibold inline-flex items-center gap-1 text-[var(--text-primary)] whitespace-nowrap"
                                        >
                                          <Download className="w-3.5 h-3.5 text-[#4338CA]" />
                                          Tải về
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        onClick={(e) => handleDeleteProject(e, project)}
                                        aria-label={`Xoá project ${project.name}`}
                                        className="h-8 w-8 rounded-lg border border-transparent hover:border-[#FCA5A5] hover:bg-[#FEE2E2] text-[var(--text-muted)] hover:text-[#B91C1C] flex items-center justify-center shrink-0"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </>
                                )}
                                {isFailed && (
                                  <>
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[11.5px] font-bold whitespace-nowrap">
                                      <XCircle className="w-3.5 h-3.5" />
                                      Failed
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteProject(e, project)}
                                      aria-label={`Xoá project ${project.name}`}
                                      className="h-8 px-2.5 rounded-lg border border-[#FCA5A5] bg-[#FEE2E2]/60 text-[#B91C1C] text-[11.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Xoá
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* 4-Stage Horizontal Stepper (clean full-width bar, zero overflow!) */}
                            {viewMode === "list" && (
                              <div className="pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-4 gap-2">
                                <StageStep label="Voice" pct={project.stages.voice} icon={Mic} isRunning={isRendering} />
                                <StageStep label="Visual" pct={project.stages.visual} icon={Wand2} isRunning={isRendering} />
                                <StageStep label="Mix" pct={project.stages.mix} icon={Sliders} isRunning={isRendering} />
                                <StageStep label="QC" pct={project.stages.qc} icon={ShieldCheck} isRunning={isRendering} />
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Live Activity · Real-time Dark Terminal */}
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden shadow-[var(--shadow-card)]">
                  <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[13.5px] font-bold text-[var(--text-primary)]">Live Activity</span>
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#E6F6EE] dark:bg-[#064E3B] text-[#0B6B43] dark:text-[#6EE7B7] text-[11px] font-bold">
                        <span className={`w-1.5 h-1.5 rounded-full ${sseConnected ? "bg-[#10B981] animate-pulse" : "bg-[#F59E0B]"}`} />
                        Real-time
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--text-secondary)] cursor-pointer">
                        <span>Auto-scroll</span>
                        <input
                          type="checkbox"
                          checked={autoScroll}
                          onChange={(e) => setAutoScroll(e.target.checked)}
                          className="accent-[#4F46E5] w-4 h-4"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleClearLogs}
                        className="h-7 px-2.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] text-[11.5px] font-semibold text-[var(--text-secondary)]"
                      >
                        Clear
                      </button>
                    </div>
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
                    className="bg-[#141626] text-[#E2E8F0] font-mono text-[12px] p-4 h-[156px] overflow-y-auto space-y-1.5"
                  >
                    {logs.length === 0 ? (
                      <div className="text-[#94A3B8]">
                        [{formatLogTime(Date.now())}] <span className="text-[#60A5FA] font-semibold">INFO</span> Studio daemon sẵn sàng tại http://127.0.0.1:17510 · MCP endpoint /mcp đang lắng nghe...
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
                            <span className="text-[#64748B]">[{formatLogTime(row.created_at)}]</span>{" "}
                            <span className={`font-bold ${lvlColor}`}>{lvl.padEnd(7, " ")}</span>{" "}
                            <span className="text-[#E2E8F0]">{row.message}</span>
                          </div>
                        );
                      })
                    )}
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
                  <h1 className="text-[20px] font-bold text-[var(--text-primary)]">Studio Settings & Environment</h1>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Thông tin môi trường chạy cục bộ (Node.js, HyperFrames Pro, Remotion, Concat.app và Voice Studio).
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3 text-[13px]">
                  <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                    <span className="text-[var(--text-muted)]">Studio Daemon URL</span>
                    <code className="font-mono text-[#4338CA]">{doctor?.studioUrl ?? "http://127.0.0.1:17510"}</code>
                  </div>
                  <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                    <span className="text-[var(--text-muted)]">Node.js Runtime</span>
                    <code className="font-mono">{doctor?.nodeVersion ?? "v22+"}</code>
                  </div>
                  <div className="flex justify-between py-2 border-b border-[var(--border-subtle)]">
                    <span className="text-[var(--text-muted)]">HyperFrames Pro Engine</span>
                    <span className="font-semibold">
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
                    <span className="font-semibold">
                      {doctor?.remotion.builtinStylesCount ?? 10} built-in · {doctor?.remotion.customStylesCount ?? 0} custom
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Pinned Project Preview & Quick Actions (Visible on Home) */}
          {nav === "home" && (
            <aside
              aria-label="Project Preview and Quick Actions"
              className="w-full xl:w-[372px] shrink-0 border-t xl:border-t-0 xl:border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 p-5"
            >
              <ProjectInspector
                project={activeProject}
                selectedVariantId={selectedVariantId}
                onSelectVariant={setSelectedVariantId}
                onOpenVoiceSwap={(v) => setSwapVariant(v)}
                onToggleApprove={handleToggleApprove}
                onOpenConcat={handleOpenConcat}
                onAnnounce={announce}
              />
            </aside>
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
