import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { untypedTable } from "@/integrations/supabase/untyped-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { ArrowLeft, Moon, Heart, CheckCircle2, Loader2, PenLine } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { format } from "date-fns";
import type { Locale } from "date-fns";
import { enUS, it as itLocale, zhCN, de, fr, es, ptBR, ru, ro } from "date-fns/locale";
import { useToast } from "@/hooks/use-toast";
import { EveningReflectionSection } from "@/components/daily-planning/EveningReflectionSection";
import BottomNavigation from "@/components/BottomNavigation";
import { useTranslation } from "react-i18next";

const DATE_FNS_LOCALES: Record<string, Locale> = {
  en: enUS,
  it: itLocale,
  zh: zhCN,
  de,
  fr,
  es,
  pt: ptBR,
  ru,
  ro,
};

function dateFnsLocale(code: string): Locale {
  const base = (code || "it").split("-")[0];
  return DATE_FNS_LOCALES[base] ?? itLocale;
}

const PRESET_MOOD_VALUES = ["great", "good", "okay", "struggling", "difficult"] as const;

const EveningReflectionPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromExplore = location.state?.from === "explore";
  const { toast } = useToast();
  const dateLocale = dateFnsLocale(i18n.resolvedLanguage || i18n.language || "it");

  const moodOptions = [
    { value: "great", emoji: "😊" },
    { value: "good", emoji: "🙂" },
    { value: "okay", emoji: "😐" },
    { value: "struggling", emoji: "😔" },
    { value: "difficult", emoji: "😣" },
  ];

  const [mood, setMood] = useState<string | null>(null);
  const [customMood, setCustomMood] = useState("");
  const [energyLevel, setEnergyLevel] = useState([5]);
  const [checkedIn, setCheckedIn] = useState(false);
  const [checkInDirty, setCheckInDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const today = new Date();
  const todayStr = format(today, "yyyy-MM-dd");

  useEffect(() => {
    if (user) loadTodayCheckIn();
  }, [user]);

  const loadTodayCheckIn = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data, error } = await untypedTable("daily_checkins")
        .select("mood, energy_level")
        .eq("user_id", user.id)
        .eq("checkin_date", todayStr)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        const savedMood = (data.mood || "").trim();
        if (savedMood && !PRESET_MOOD_VALUES.includes(savedMood as (typeof PRESET_MOOD_VALUES)[number])) {
          setMood("other");
          setCustomMood(savedMood);
        } else {
          setMood(savedMood || null);
          setCustomMood("");
        }
        setEnergyLevel([data.energy_level ?? 5]);
        setCheckedIn(true);
        setCheckInDirty(false);
      }
    } catch (error) {
      console.error("Error loading check-in:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckIn = async () => {
    const finalMood = mood === "other" ? customMood.trim() : mood;
    if (!finalMood) {
      toast({
        title: t("evening_reflection.select_mood"),
        description: t("evening_reflection.select_mood_desc"),
        variant: "destructive",
      });
      return;
    }
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await untypedTable("daily_checkins").upsert(
        {
          user_id: user.id,
          checkin_date: todayStr,
          mood: finalMood,
          energy_level: energyLevel[0],
        },
        { onConflict: "user_id,checkin_date" }
      );
      if (error) throw error;
      setCheckedIn(true);
      setCheckInDirty(false);
      toast({
        title: t("evening_reflection.checkin_complete"),
        description: t("evening_reflection.checkin_saved"),
      });
    } catch (error) {
      console.error("Error saving check-in:", error);
      toast({
        title: t("common.error"),
        description: t("evening_reflection.failed_checkin"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-app-main">
      <header className="sticky top-0 safe-area-header z-50 bg-background/90 backdrop-blur-md border-b border-border/50">
        <div className="max-w-xl mx-auto px-4 py-3.5 flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate(fromExplore ? "/explore" : "/dashboard")}
            className="rounded-full h-10 w-10 shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-foreground flex items-center gap-2">
              <Moon className="h-4.5 w-4.5 text-[#9B5BDB] shrink-0" />
              <span className="truncate">{t("evening_reflection.title")}</span>
            </h1>
            <p className="text-xs text-muted-foreground capitalize">
              {format(today, "EEEE, d MMMM", { locale: dateLocale })}
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-6 space-y-6">
        {/* Card 1: Calm Daily Check-in */}
        <section className="rounded-3xl border border-border/60 bg-card/90 p-5 sm:p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-[#9B5BDB]/12 flex items-center justify-center shrink-0">
                <Heart className="h-4.5 w-4.5 text-[#9B5BDB]" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-foreground leading-tight">
                  {t("evening_reflection.daily_checkin")}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t("evening_reflection.how_feel")}
                </p>
              </div>
            </div>
            {checkedIn && !checkInDirty && (
              <span className="text-xs font-medium text-[#9B5BDB] flex items-center gap-1 shrink-0">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t("evening_reflection.complete")}
              </span>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-6">
              {/* Mood grid */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {moodOptions.map((option) => {
                    const isSelected = mood === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          setMood(option.value);
                          setCheckInDirty(true);
                        }}
                        className={`min-h-[46px] px-3.5 py-2.5 rounded-2xl border text-left transition-all flex items-center gap-2.5 active:scale-[0.98] ${
                          isSelected
                            ? "bg-[#9B5BDB]/15 border-[#9B5BDB]/60 text-foreground font-semibold shadow-sm"
                            : "bg-muted/35 border-border/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                        }`}
                      >
                        <span className="text-lg leading-none">{option.emoji}</span>
                        <span className="text-sm truncate">
                          {t(`evening_reflection.moods.${option.value}`)}
                        </span>
                      </button>
                    );
                  })}

                  {/* "Altro" free-text option */}
                  <button
                    type="button"
                    onClick={() => {
                      setMood("other");
                      setCheckInDirty(true);
                    }}
                    className={`min-h-[46px] px-3.5 py-2.5 rounded-2xl border text-left transition-all flex items-center gap-2.5 active:scale-[0.98] ${
                      mood === "other"
                        ? "bg-[#9B5BDB]/15 border-[#9B5BDB]/60 text-foreground font-semibold shadow-sm"
                        : "bg-muted/35 border-border/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <PenLine className="h-4 w-4 text-[#9B5BDB] shrink-0" />
                    <span className="text-sm truncate">
                      {t("trigger_tracking.emotions.other", "Altro")}
                    </span>
                  </button>
                </div>

                {mood === "other" && (
                  <div className="pt-1 animate-fade-in">
                    <Input
                      dir="ltr"
                      value={customMood}
                      onChange={(e) => {
                        setCustomMood(e.target.value);
                        setCheckInDirty(true);
                      }}
                      placeholder={t("evening_reflection.custom_mood_placeholder", "Scrivi liberamente come ti sei sentito oggi...")}
                      className="h-11 rounded-xl bg-background text-base sm:text-sm"
                      autoFocus
                    />
                  </div>
                )}
              </div>

              {/* Energy slider */}
              <div className="space-y-3 pt-2 border-t border-border/40">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground">
                    {t("evening_reflection.energy_level")}
                  </p>
                  <span className="text-sm font-semibold font-mono tabular-nums text-[#9B5BDB]">
                    {energyLevel[0]}/10
                  </span>
                </div>
                <Slider
                  value={energyLevel}
                  onValueChange={(val) => {
                    setEnergyLevel(val);
                    setCheckInDirty(true);
                  }}
                  max={10}
                  min={1}
                  step={1}
                  className="w-full"
                  rangeClassName="bg-[#9B5BDB]"
                  thumbClassName="border-[#9B5BDB] bg-[#9B5BDB]"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{t("evening_reflection.low_energy")}</span>
                  <span>{t("evening_reflection.high_energy")}</span>
                </div>
              </div>

              {(!checkedIn || checkInDirty) && (
                <Button
                  onClick={handleCheckIn}
                  className="w-full h-11 rounded-2xl bg-[#9B5BDB] hover:bg-[#8b4bca] text-white font-semibold shadow-soft"
                  disabled={saving || (mood === "other" && !customMood.trim())}
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                  )}
                  {checkedIn
                    ? t("common.save", "Salva modifiche")
                    : t("evening_reflection.complete_checkin")}
                </Button>
              )}
            </div>
          )}
        </section>

        {/* Card 2: Simplified Evening Reflection */}
        <EveningReflectionSection userId={user?.id} reflectionDate={todayStr} />
      </main>
      <BottomNavigation />
    </div>
  );
};

export default EveningReflectionPage;
