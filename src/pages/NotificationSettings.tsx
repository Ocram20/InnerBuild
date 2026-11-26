import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useTheme } from "next-themes";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { localizeSuggestedHabitTitle } from "@/lib/templateLocalization";
import {
  registerNotificationServiceWorker,
  showAppNotification,
  markPastScheduledTimesAsFiredToday,
} from "@/lib/notifications";
import {
  ArrowLeft,
  Bell,
  BellRing,
  CheckCircle2,
  Flame,
  Moon,
  Shield,
  Target,
  Calendar,
  Save,
  Send,
  RotateCcw,
  Pencil,
} from "lucide-react";
import BottomNavigation from "@/components/BottomNavigation";

interface HabitNotificationConfig {
  id: string;
  rawTitle: string;
  enabled: boolean;
  time: string;
  customMessage?: string;
}

interface ToolNotificationConfig {
  enabled: boolean;
  time: string;
  customMessage?: string;
}

export default function NotificationSettings() {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission>(() => {
    try {
      return typeof window !== "undefined" && "Notification" in window && Notification?.permission
        ? Notification.permission
        : "default";
    } catch {
      return "default";
    }
  });

  const [saving, setSaving] = useState(false);
  const [testingNotification, setTestingNotification] = useState<string | null>(null);

  // Status flags for active features
  const [hasActiveDetoxChallenges, setHasActiveDetoxChallenges] = useState<boolean>(false);
  const [hasActiveRenewalJourney, setHasActiveRenewalJourney] = useState<boolean>(false);

  // Granular Tool Notification Configurations
  const [detoxConfig, setDetoxConfig] = useState<ToolNotificationConfig>({
    enabled: true,
    time: "12:00",
    customMessage: "",
  });

  const [eveningConfig, setEveningConfig] = useState<ToolNotificationConfig>({
    enabled: true,
    time: "21:30",
    customMessage: "",
  });

  const [dailyPlanningConfig, setDailyPlanningConfig] = useState<ToolNotificationConfig>({
    enabled: true,
    time: "08:00",
    customMessage: "",
  });

  const [renewalConfig, setRenewalConfig] = useState<ToolNotificationConfig>({
    enabled: true,
    time: "20:00",
    customMessage: "",
  });

  // Active User Habits Notification Configurations
  const [habitConfigs, setHabitConfigs] = useState<HabitNotificationConfig[]>([]);

  // Snapshot tracking for Dirty State (Save button active only if modified)
  const [initialSnapshot, setInitialSnapshot] = useState<string>("");
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Register Service Worker on mount
  useEffect(() => {
    registerNotificationServiceWorker();
  }, []);

  // Fetch active habits, detox challenges, and recovery journey status from Supabase
  useEffect(() => {
    if (!user) return;
    fetchUserDataAndSettings();
  }, [user]);

  const buildSnapshot = (
    detox: ToolNotificationConfig,
    evening: ToolNotificationConfig,
    dailyPlanning: ToolNotificationConfig,
    renewal: ToolNotificationConfig,
    habits: HabitNotificationConfig[]
  ) =>
    JSON.stringify({
      detox: { enabled: detox.enabled, time: detox.time, customMessage: detox.customMessage || "" },
      evening: { enabled: evening.enabled, time: evening.time, customMessage: evening.customMessage || "" },
      dailyPlanning: {
        enabled: dailyPlanning.enabled,
        time: dailyPlanning.time,
        customMessage: dailyPlanning.customMessage || "",
      },
      renewal: { enabled: renewal.enabled, time: renewal.time, customMessage: renewal.customMessage || "" },
      habits: habits.map((h) => ({
        id: h.id,
        enabled: h.enabled,
        time: h.time,
        customMessage: h.customMessage || "",
      })),
    });

  const persistPreferencesToStorage = (
    detox: ToolNotificationConfig,
    evening: ToolNotificationConfig,
    dailyPlanning: ToolNotificationConfig,
    renewal: ToolNotificationConfig,
    habits: HabitNotificationConfig[],
    activeDetox: boolean,
    activeRenewal: boolean
  ) => {
    const preferences = {
      detox: {
        enabled: detox.enabled,
        time: detox.time,
        customMessage: detox.customMessage || "",
      },
      evening: {
        enabled: evening.enabled,
        time: evening.time,
        customMessage: evening.customMessage || "",
      },
      dailyPlanning: {
        enabled: dailyPlanning.enabled,
        time: dailyPlanning.time,
        customMessage: dailyPlanning.customMessage || "",
      },
      renewal: {
        enabled: renewal.enabled,
        time: renewal.time,
        customMessage: renewal.customMessage || "",
      },
      habits: habits.map((h) => ({
        id: h.id,
        rawTitle: h.rawTitle,
        enabled: h.enabled,
        time: h.time,
        customMessage: h.customMessage || "",
      })),
      hasActiveDetoxChallenges: activeDetox,
      hasActiveRenewalJourney: activeRenewal,
      updatedAt: new Date().toISOString(),
    };

    markPastScheduledTimesAsFiredToday(preferences);
    localStorage.setItem("innerbuild_notification_preferences", JSON.stringify(preferences));
    window.dispatchEvent(new Event("innerbuild-notifications-updated"));
  };

  const fetchUserDataAndSettings = async () => {
    if (!user) return;
    try {
      const { data: habitsData } = await supabase
        .from("habits")
        .select("id, title, is_active")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      const activeHabits = habitsData || [];

      const { data: challengesData } = await supabase
        .from("detox_challenges")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "active");

      const activeDetoxStatus = (challengesData || []).length > 0;
      setHasActiveDetoxChallenges(activeDetoxStatus);

      const { data: journeyData } = await supabase
        .from("recovery_journey")
        .select("id, is_active")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      const activeJourneyStatus = Boolean(journeyData && journeyData.is_active);
      setHasActiveRenewalJourney(activeJourneyStatus);

      let loadedDetox: ToolNotificationConfig = { enabled: true, time: "12:00", customMessage: "" };
      let loadedEvening: ToolNotificationConfig = { enabled: true, time: "21:30", customMessage: "" };
      let loadedDailyPlanning: ToolNotificationConfig = { enabled: true, time: "08:00", customMessage: "" };
      let loadedRenewal: ToolNotificationConfig = { enabled: true, time: "20:00", customMessage: "" };
      const savedHabitsMap = new Map<string, { enabled: boolean; time: string; customMessage: string }>();

      const savedPreferencesStr = localStorage.getItem("innerbuild_notification_preferences");

      if (savedPreferencesStr) {
        try {
          const parsed = JSON.parse(savedPreferencesStr);
          if (parsed.detox) loadedDetox = { customMessage: "", ...parsed.detox };
          if (parsed.evening) loadedEvening = { customMessage: "", ...parsed.evening };
          if (parsed.dailyPlanning) loadedDailyPlanning = { customMessage: "", ...parsed.dailyPlanning };
          if (parsed.renewal) loadedRenewal = { customMessage: "", ...parsed.renewal };
          if (parsed.habits && Array.isArray(parsed.habits)) {
            parsed.habits.forEach((h: { id: string; enabled?: boolean; time?: string; customMessage?: string }) => {
              savedHabitsMap.set(h.id, {
                enabled: h.enabled ?? true,
                time: h.time ?? "08:30",
                customMessage: h.customMessage ?? "",
              });
            });
          }
        } catch (e) {
          console.error("Error parsing saved notification preferences:", e);
        }
      }

      setDetoxConfig(loadedDetox);
      setEveningConfig(loadedEvening);
      setDailyPlanningConfig(loadedDailyPlanning);
      setRenewalConfig(loadedRenewal);

      const syncedHabits: HabitNotificationConfig[] = activeHabits.map((h, idx) => {
        const saved = savedHabitsMap.get(h.id);
        return {
          id: h.id,
          rawTitle: h.title,
          enabled: saved ? saved.enabled : true,
          time: saved ? saved.time : idx % 2 === 0 ? "08:30" : "20:00",
          customMessage: saved ? saved.customMessage : "",
        };
      });

      setHabitConfigs(syncedHabits);

      persistPreferencesToStorage(
        loadedDetox,
        loadedEvening,
        loadedDailyPlanning,
        loadedRenewal,
        syncedHabits,
        activeDetoxStatus,
        activeJourneyStatus
      );

      setInitialSnapshot(
        buildSnapshot(loadedDetox, loadedEvening, loadedDailyPlanning, loadedRenewal, syncedHabits)
      );
      setIsDirty(false);
    } catch (err) {
      console.error("Error fetching user data for notification settings:", err);
    }
  };

  // Re-evaluate dirty state and auto-save whenever any config changes
  useEffect(() => {
    if (!initialSnapshot) return;

    const currentSnapshot = buildSnapshot(
      detoxConfig,
      eveningConfig,
      dailyPlanningConfig,
      renewalConfig,
      habitConfigs
    );

    const dirty = currentSnapshot !== initialSnapshot;
    setIsDirty(dirty);

    if (dirty) {
      persistPreferencesToStorage(
        detoxConfig,
        eveningConfig,
        dailyPlanningConfig,
        renewalConfig,
        habitConfigs,
        hasActiveDetoxChallenges,
        hasActiveRenewalJourney
      );
    }
  }, [
    detoxConfig,
    eveningConfig,
    dailyPlanningConfig,
    renewalConfig,
    habitConfigs,
    initialSnapshot,
    hasActiveDetoxChallenges,
    hasActiveRenewalJourney,
  ]);

  const handleRequestPermission = async () => {
    if (!("Notification" in window)) {
      toast({
        title: t("common.error", "Errore"),
        description: t("notifications_settings.not_supported", "Questo browser non supporta le notifiche Web Push."),
        variant: "destructive",
      });
      return;
    }

    try {
      await registerNotificationServiceWorker();
      const permission = await Notification.requestPermission();
      setPermissionStatus(permission);
      if (permission === "granted") {
        persistPreferencesToStorage(
          detoxConfig,
          eveningConfig,
          dailyPlanningConfig,
          renewalConfig,
          habitConfigs,
          hasActiveDetoxChallenges,
          hasActiveRenewalJourney
        );
        await showAppNotification({
          title: "InnerBuild",
          body: t(
            "notifications_settings.permission_granted",
            "Notifiche Attivate! Ora riceverai i promemoria nei momenti pianificati."
          ),
          tag: "innerbuild-permission-granted",
          url: "/notification-settings",
        });
        toast({
          title: t(
            "notifications_settings.permission_granted",
            "Notifiche Attivate! Ora riceverai i promemoria nei momenti pianificati."
          ),
        });
      } else if (permission === "denied") {
        toast({
          title: t("notifications_settings.inactive", "Notifiche Bloccate"),
          description: t(
            "notifications_settings.permission_denied",
            "Abilita i permessi dalle impostazioni del browser per ricevere i promemoria."
          ),
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Permission request error:", error);
    }
  };

  const handleSaveSettings = () => {
    if (!isDirty || saving) return;
    setSaving(true);

    persistPreferencesToStorage(
      detoxConfig,
      eveningConfig,
      dailyPlanningConfig,
      renewalConfig,
      habitConfigs,
      hasActiveDetoxChallenges,
      hasActiveRenewalJourney
    );

    const newSnapshot = buildSnapshot(
      detoxConfig,
      eveningConfig,
      dailyPlanningConfig,
      renewalConfig,
      habitConfigs
    );

    setTimeout(() => {
      setSaving(false);
      setInitialSnapshot(newSnapshot);
      setIsDirty(false);
      toast({
        title: t("notifications_settings.saved_title", "Impostazioni Salvate"),
        description: t(
          "notifications_settings.saved_success",
          "I tuoi orari e i promemoria sono stati aggiornati con successo."
        ),
      });
    }, 300);
  };

  const handleTestNotification = async (toolKey: string, title: string, body: string) => {
    setTestingNotification(toolKey);

    try {
      let currentPerm = permissionStatus;
      if ("Notification" in window && Notification.permission === "default") {
        currentPerm = await Notification.requestPermission();
        setPermissionStatus(currentPerm);
      } else if ("Notification" in window) {
        currentPerm = Notification.permission;
        setPermissionStatus(currentPerm);
      }

      await showAppNotification({
        title,
        body,
        tag: `innerbuild-test-${toolKey}-${Date.now()}`,
        url: "/notification-settings",
      });

      if (currentPerm === "denied") {
        toast({
          title: `🔔 ${title}`,
          description: `${body} (${t(
            "notifications_settings.permission_denied",
            "Abilita i permessi nelle impostazioni del browser per ricevere la notifica di sistema."
          )})`,
        });
      } else {
        toast({
          title: `🔔 ${title}`,
          description: body,
        });
      }
    } catch (e) {
      console.error("Failed to send test notification:", e);
    } finally {
      setTimeout(() => setTestingNotification(null), 1000);
    }
  };

  const renderTimeInput = (value: string, onChange: (v: string) => void, disabled = false) => (
    <div
      className={`inline-flex items-center rounded-xl border border-border/80 dark:border-white/15 bg-muted/70 dark:bg-[#0f1419] px-2.5 py-1.5 transition-opacity ${
        disabled ? "opacity-45" : ""
      }`}
    >
      <input
        type="time"
        value={value}
        disabled={disabled}
        style={{ colorScheme: isDark ? "dark" : "light" }}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent border-none outline-none text-xs font-mono font-bold text-foreground w-[92px] text-center cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  );

  const renderCustomMessageEditor = ({
    value,
    defaultText,
    onChange,
    onTest,
    testKey,
    accentClass = "text-primary",
    disabled = false,
  }: {
    value: string;
    defaultText: string;
    onChange: (next: string) => void;
    onTest: () => void;
    testKey: string;
    accentClass?: string;
    disabled?: boolean;
  }) => {
    const isCustomized = value.trim().length > 0;
    const isTesting = testingNotification === testKey;

    return (
      <div className="space-y-2 rounded-xl bg-muted/40 dark:bg-muted/25 border border-border/40 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Pencil className="h-3 w-3 shrink-0" />
            {t("notifications_settings.notification_text", "Testo Notifica")}
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            {isCustomized && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="text-muted-foreground hover:text-foreground text-[11px] font-medium flex items-center gap-1 transition-colors"
                title={t("common.reset", "Ripristina predefinito")}
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t("common.reset", "Reset")}</span>
              </button>
            )}
            <button
              type="button"
              disabled={isTesting}
              onClick={onTest}
              className={`${accentClass} hover:underline text-[11px] font-bold flex items-center gap-1 shrink-0 disabled:opacity-50`}
            >
              <Send className="h-3 w-3" />
              <span>{t("notifications_settings.test", "Prova")}</span>
            </button>
          </div>
        </div>

        <Input
          dir="ltr"
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={defaultText}
          className="h-9 rounded-lg text-xs bg-background border-border/60 placeholder:text-muted-foreground/70 placeholder:italic"
        />
      </div>
    );
  };

  const defaultDetoxTemplate = t(
    "notifications_settings.templates.detox",
    "Non dimenticare il tuo check-in Detox di oggi. Come sta andando la tua sfida?"
  );
  const defaultEveningTemplate = t(
    "notifications_settings.templates.evening",
    "Prenditi un momento per riflettere sulla tua giornata. Scrivi la tua gratitudine quotidiana."
  );
  const defaultDailyPlanningTemplate = t(
    "notifications_settings.templates.daily_planning",
    "Dai un'occhiata alla tua lista di cose da fare. Qual è il tuo obiettivo principale per oggi?"
  );
  const defaultRenewalTemplate = t(
    "notifications_settings.templates.renewal",
    "Il tuo programma The Renewal ha un nuovo step. Fai il check-in per vedere i progressi."
  );

  return (
    <div className="min-h-screen pb-app-main bg-[#F8FAFC] dark:bg-[#0f1419] text-foreground relative overflow-x-hidden">
      {/* Background ambient blur circles matching dark mode */}
      <div className="hidden dark:block bg-blur-circle bg-[#4b9b75] -top-20 -left-20" />
      <div className="hidden dark:block bg-blur-circle bg-[#4D87D9] top-1/2 -right-20" />

      {/* Header */}
      <header className="sticky top-0 safe-area-header z-50 bg-background/95 backdrop-blur-md border-b border-border/50">
        <div className="max-w-lg mx-auto w-full px-4 py-3 flex items-center justify-between gap-2">
          <button
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-card border border-border/50 text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="text-center min-w-0">
            <h1 className="text-base font-extrabold text-foreground tracking-tight truncate">
              {t("notifications_settings.title", "Impostazioni Notifiche")}
            </h1>
            <p className="text-[10px] text-muted-foreground font-medium truncate">
              {t("notifications_settings.subtitle", "Controllo granulare promemoria PWA")}
            </p>
          </div>

          <Button
            size="sm"
            onClick={handleSaveSettings}
            disabled={!isDirty || saving}
            className={`h-8 rounded-full text-xs font-semibold px-3.5 transition-all shrink-0 ${
              isDirty && !saving
                ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-soft cursor-pointer opacity-100"
                : "bg-muted text-muted-foreground opacity-40 cursor-not-allowed pointer-events-none"
            }`}
          >
            <Save className="h-3.5 w-3.5 mr-1" />
            {t("notifications_settings.save", "Salva")}
          </Button>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-5 space-y-5">
        {/* Permission Banner Card */}
        <section className="rounded-2xl border border-border/60 dark:border-white/5 bg-card dark:bg-[#1a212e]/80 p-4 shadow-elevated card-elevated">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  permissionStatus === "granted"
                    ? "bg-emerald-500/20 text-emerald-500 dark:text-emerald-400"
                    : "bg-amber-500/20 text-amber-500 dark:text-amber-400"
                }`}
              >
                {permissionStatus === "granted" ? <BellRing className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-foreground">
                  {t("notifications_settings.web_push_status", "Stato Notifiche Web Push")}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {permissionStatus === "granted"
                    ? t("notifications_settings.active_device", "Notifiche attive sul tuo dispositivo")
                    : permissionStatus === "denied"
                    ? t("notifications_settings.blocked_browser", "Notifiche bloccate nelle impostazioni browser")
                    : t("notifications_settings.not_activated", "Notifiche non ancora attivate")}
                </p>
              </div>
            </div>

            {permissionStatus !== "granted" && (
              <Button
                size="sm"
                onClick={handleRequestPermission}
                className="rounded-xl bg-primary text-primary-foreground text-xs font-semibold px-3 shrink-0"
              >
                {t("notifications_settings.activate", "Attiva")}
              </Button>
            )}

            {permissionStatus === "granted" && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-extrabold flex items-center gap-1 shrink-0">
                <CheckCircle2 className="h-3 w-3" /> {t("notifications_settings.active", "Attivo")}
              </span>
            )}
          </div>
        </section>

        {/* SECTION 1: HABITS REMINDERS */}
        <section className="rounded-2xl border border-border/60 dark:border-white/5 bg-card dark:bg-[#1a212e]/80 p-4 space-y-3.5 shadow-elevated">
          <div className="flex items-center justify-between border-b border-border/40 pb-2.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[#4b9b75]/20 text-[#4b9b75]">
                <Target className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-foreground">
                  {t("notifications_settings.habits_title", "Promemoria Abitudini")}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {t("notifications_settings.habits_desc", "Orario e testo personalizzabili per ogni abitudine")}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            {habitConfigs.length > 0 ? (
              habitConfigs.map((habit) => {
                const localizedTitle = localizeSuggestedHabitTitle(t, habit.rawTitle);
                const habitTemplate = t(
                  "notifications_settings.templates.habit",
                  `È ora di ${localizedTitle}. Bastano pochi minuti per costruire costanza!`,
                  { title: localizedTitle }
                );
                const effectiveBody = habit.customMessage?.trim() || habitTemplate;

                return (
                  <div
                    key={habit.id}
                    className="p-3.5 rounded-xl bg-background/80 dark:bg-[#0f1419]/60 border border-border/60 dark:border-white/10 flex flex-col gap-3 transition-all"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-sm font-bold text-foreground leading-snug break-words min-w-0 flex-1">
                        {localizedTitle}
                      </span>

                      <Switch
                        className="shrink-0 mt-0.5"
                        checked={habit.enabled}
                        onCheckedChange={(checked) =>
                          setHabitConfigs((prev) =>
                            prev.map((h) => (h.id === habit.id ? { ...h, enabled: checked } : h))
                          )
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        {t("notifications_settings.notification_time", "Orario Notifica")}
                      </span>
                      {renderTimeInput(
                        habit.time,
                        (val) =>
                          setHabitConfigs((prev) =>
                            prev.map((h) => (h.id === habit.id ? { ...h, time: val } : h))
                          ),
                        !habit.enabled
                      )}
                    </div>

                    {renderCustomMessageEditor({
                      value: habit.customMessage || "",
                      defaultText: habitTemplate,
                      disabled: !habit.enabled,
                      testKey: `Habit-${habit.id}`,
                      onChange: (next) =>
                        setHabitConfigs((prev) =>
                          prev.map((h) => (h.id === habit.id ? { ...h, customMessage: next } : h))
                        ),
                      onTest: () =>
                        handleTestNotification(
                          `Habit-${habit.id}`,
                          `Promemoria: ${localizedTitle}`,
                          effectiveBody
                        ),
                    })}
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-muted-foreground italic text-center py-2">
                {t("notifications_settings.no_active_habits", "Nessuna abitudine attiva al momento.")}
              </p>
            )}
          </div>
        </section>

        {/* SECTION 2: DETOX CHALLENGES */}
        {hasActiveDetoxChallenges && (
          <section className="rounded-2xl border border-border/60 dark:border-white/5 bg-card dark:bg-[#1a212e]/80 p-4 space-y-3 shadow-elevated">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-[#4b9b75]/20 text-[#4b9b75] shrink-0">
                  <Flame className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-foreground">
                    {t("notifications_settings.detox_title", "Check-in Sfide Detox")}
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    {t("notifications_settings.detox_desc", "Verifica del progresso quotidiano detox")}
                  </p>
                </div>
              </div>

              <Switch
                className="shrink-0"
                checked={detoxConfig.enabled}
                onCheckedChange={(checked) => setDetoxConfig((prev) => ({ ...prev, enabled: checked }))}
              />
            </div>

            {detoxConfig.enabled && (
              <div className="pt-2.5 border-t border-border/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    {t("notifications_settings.notification_time", "Orario Notifica")}
                  </span>
                  {renderTimeInput(detoxConfig.time, (val) =>
                    setDetoxConfig((prev) => ({ ...prev, time: val }))
                  )}
                </div>

                {renderCustomMessageEditor({
                  value: detoxConfig.customMessage || "",
                  defaultText: defaultDetoxTemplate,
                  testKey: "detox",
                  onChange: (next) => setDetoxConfig((prev) => ({ ...prev, customMessage: next })),
                  onTest: () =>
                    handleTestNotification(
                      "detox",
                      t("notifications_settings.detox_title", "Check-in Sfida Detox"),
                      detoxConfig.customMessage?.trim() || defaultDetoxTemplate
                    ),
                })}
              </div>
            )}
          </section>
        )}

        {/* SECTION 3: EVENING REFLECTION */}
        <section className="rounded-2xl border border-border/60 dark:border-white/5 bg-card dark:bg-[#1a212e]/80 p-4 space-y-3 shadow-elevated">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-[#C377D7]/20 text-[#C377D7] shrink-0">
                <Moon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-foreground">
                  {t("notifications_settings.evening_title", "Riflessione Serale")}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {t("notifications_settings.evening_desc", "Check-in serale dell'umore e gratitudine")}
                </p>
              </div>
            </div>

            <Switch
              className="shrink-0"
              checked={eveningConfig.enabled}
              onCheckedChange={(checked) => setEveningConfig((prev) => ({ ...prev, enabled: checked }))}
            />
          </div>

          {eveningConfig.enabled && (
            <div className="pt-2.5 border-t border-border/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  {t("notifications_settings.notification_time", "Orario Notifica")}
                </span>
                {renderTimeInput(eveningConfig.time, (val) =>
                  setEveningConfig((prev) => ({ ...prev, time: val }))
                )}
              </div>

              {renderCustomMessageEditor({
                value: eveningConfig.customMessage || "",
                defaultText: defaultEveningTemplate,
                testKey: "evening",
                accentClass: "text-[#9B5BDB] dark:text-[#C377D7]",
                onChange: (next) => setEveningConfig((prev) => ({ ...prev, customMessage: next })),
                onTest: () =>
                  handleTestNotification(
                    "evening",
                    t("notifications_settings.evening_title", "Riflessione Serale"),
                    eveningConfig.customMessage?.trim() || defaultEveningTemplate
                  ),
              })}
            </div>
          )}
        </section>

        {/* SECTION 4: DAILY PLANNING */}
        <section className="rounded-2xl border border-border/60 dark:border-white/5 bg-card dark:bg-[#1a212e]/80 p-4 space-y-3 shadow-elevated">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-[#4b9b75]/20 text-[#4b9b75] shrink-0">
                <Calendar className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-foreground">
                  {t("notifications_settings.daily_planning_title", "Pianificazione Giornaliera")}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {t("notifications_settings.daily_planning_desc", "Promemoria mattutino per la lista To-Do")}
                </p>
              </div>
            </div>

            <Switch
              className="shrink-0"
              checked={dailyPlanningConfig.enabled}
              onCheckedChange={(checked) => setDailyPlanningConfig((prev) => ({ ...prev, enabled: checked }))}
            />
          </div>

          {dailyPlanningConfig.enabled && (
            <div className="pt-2.5 border-t border-border/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  {t("notifications_settings.notification_time", "Orario Notifica")}
                </span>
                {renderTimeInput(dailyPlanningConfig.time, (val) =>
                  setDailyPlanningConfig((prev) => ({ ...prev, time: val }))
                )}
              </div>

              {renderCustomMessageEditor({
                value: dailyPlanningConfig.customMessage || "",
                defaultText: defaultDailyPlanningTemplate,
                testKey: "dailyPlanning",
                accentClass: "text-[#4b9b75]",
                onChange: (next) => setDailyPlanningConfig((prev) => ({ ...prev, customMessage: next })),
                onTest: () =>
                  handleTestNotification(
                    "dailyPlanning",
                    t("notifications_settings.daily_planning_title", "Pianificazione Giornaliera"),
                    dailyPlanningConfig.customMessage?.trim() || defaultDailyPlanningTemplate
                  ),
              })}
            </div>
          )}
        </section>

        {/* SECTION 5: THE RENEWAL PROGRAM */}
        {hasActiveRenewalJourney && (
          <section className="rounded-2xl border border-border/60 dark:border-white/5 bg-card dark:bg-[#1a212e]/80 p-4 space-y-3 shadow-elevated">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-[#4D87D9]/20 text-[#4D87D9] shrink-0">
                  <Shield className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-foreground">
                    {t("notifications_settings.renewal_title", "Programma The Renewal")}
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    {t("notifications_settings.renewal_desc", "Progresso e check-in di recovery")}
                  </p>
                </div>
              </div>

              <Switch
                className="shrink-0"
                checked={renewalConfig.enabled}
                onCheckedChange={(checked) => setRenewalConfig((prev) => ({ ...prev, enabled: checked }))}
              />
            </div>

            {renewalConfig.enabled && (
              <div className="pt-2.5 border-t border-border/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    {t("notifications_settings.notification_time", "Orario Notifica")}
                  </span>
                  {renderTimeInput(renewalConfig.time, (val) =>
                    setRenewalConfig((prev) => ({ ...prev, time: val }))
                  )}
                </div>

                {renderCustomMessageEditor({
                  value: renewalConfig.customMessage || "",
                  defaultText: defaultRenewalTemplate,
                  testKey: "renewal",
                  accentClass: "text-[#4D87D9]",
                  onChange: (next) => setRenewalConfig((prev) => ({ ...prev, customMessage: next })),
                  onTest: () =>
                    handleTestNotification(
                      "renewal",
                      t("notifications_settings.renewal_title", "The Renewal Program"),
                      renewalConfig.customMessage?.trim() || defaultRenewalTemplate
                    ),
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <BottomNavigation />
    </div>
  );
}
