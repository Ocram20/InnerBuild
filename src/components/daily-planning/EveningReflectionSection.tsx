import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Moon,
  Heart,
  Lightbulb,
  Save,
  Plus,
  X,
  Check,
  PartyPopper,
  Zap,
  Coffee,
  Book,
  Smile,
  Target,
  PenLine,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useTranslation } from "react-i18next";

interface DailyReflection {
  id?: string;
  day_summary: string[];
  grateful_for: string[];
  lessons_learned: string[];
  original_language?: string | null;
}

interface EveningReflectionSectionProps {
  userId: string | undefined;
  reflectionDate: string;
}

const PRESET_DAY_SUMMARY_VALUES = ["productive", "relaxing", "challenging", "learning", "social", "mixed"];
const PRESET_LESSONS_VALUES = ["patience", "focus", "self_care", "gratitude", "resilience", "balance"];

export function EveningReflectionSection({ userId, reflectionDate }: EveningReflectionSectionProps) {
  const [reflection, setReflection] = useState<DailyReflection>({
    day_summary: [],
    grateful_for: [],
    lessons_learned: [],
    original_language: null,
  });
  const [newGratitude, setNewGratitude] = useState("");
  const [showCustomDayInput, setShowCustomDayInput] = useState(false);
  const [customDayText, setCustomDayText] = useState("");
  const [showCustomLessonInput, setShowCustomLessonInput] = useState(false);
  const [customLessonText, setCustomLessonText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showMotivation, setShowMotivation] = useState(false);
  const [motivationMessage, setMotivationMessage] = useState("");
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const MOTIVATIONAL_MESSAGES =
    t("evening_reflection_section.motivation_messages", { returnObjects: true }) as string[];

  useEffect(() => {
    if (userId) {
      fetchReflection();
    }
  }, [userId, reflectionDate]);

  const fetchReflection = async () => {
    if (!userId) return;

    const { data, error } = await supabase
      .from("daily_reflections")
      .select("*")
      .eq("user_id", userId)
      .eq("reflection_date", reflectionDate)
      .maybeSingle();

    if (error) {
      console.error("Error fetching reflection:", error);
    } else if (data) {
      const parseArray = (value: unknown): string[] => {
        if (Array.isArray(value)) return value.map(String);
        if (typeof value === "string") {
          try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed.map(String) : [value];
          } catch {
            return value.trim() ? [value] : [];
          }
        }
        return [];
      };
      const loadedDaySummary = parseArray(data.day_summary);
      const loadedLessons = parseArray(data.lessons_learned);
      setReflection({
        id: data.id,
        day_summary: loadedDaySummary,
        grateful_for: data.grateful_for || [],
        lessons_learned: loadedLessons,
        original_language: (data as { original_language?: string | null }).original_language ?? null,
      });
      if (loadedDaySummary.some((v) => !PRESET_DAY_SUMMARY_VALUES.includes(v))) {
        setShowCustomDayInput(true);
      }
      if (loadedLessons.some((v) => !PRESET_LESSONS_VALUES.includes(v))) {
        setShowCustomLessonInput(true);
      }
    }
    setLoading(false);
  };

  const addGratitude = () => {
    const trimmed = newGratitude.trim();
    if (!trimmed || reflection.grateful_for.length >= 3) return;
    setReflection((prev) => ({
      ...prev,
      grateful_for: [...prev.grateful_for, trimmed],
    }));
    setNewGratitude("");
    setHasUnsavedChanges(true);
  };

  const removeGratitude = (index: number) => {
    setReflection((prev) => ({
      ...prev,
      grateful_for: prev.grateful_for.filter((_, i) => i !== index),
    }));
    setHasUnsavedChanges(true);
  };

  const toggleTag = (field: "day_summary" | "lessons_learned", value: string) => {
    setReflection((prev) => {
      const currentArray = prev[field];
      const newArray = currentArray.includes(value)
        ? currentArray.filter((item) => item !== value)
        : [...currentArray, value];
      return { ...prev, [field]: newArray };
    });
    setHasUnsavedChanges(true);
  };

  const addCustomTag = (field: "day_summary" | "lessons_learned") => {
    const raw = field === "day_summary" ? customDayText : customLessonText;
    const trimmed = raw.trim();
    if (!trimmed) return;

    setReflection((prev) => {
      if (prev[field].includes(trimmed)) return prev;
      return { ...prev, [field]: [...prev[field], trimmed] };
    });
    if (field === "day_summary") {
      setCustomDayText("");
    } else {
      setCustomLessonText("");
    }
    setHasUnsavedChanges(true);
  };

  const saveReflection = async () => {
    if (!userId) return;
    setSaving(true);

    // Include any pending typed custom text so the user never loses what they typed before clicking Save
    const finalDaySummary = [...reflection.day_summary];
    if (customDayText.trim() && !finalDaySummary.includes(customDayText.trim())) {
      finalDaySummary.push(customDayText.trim());
    }
    const finalGratitude = [...reflection.grateful_for];
    if (newGratitude.trim() && finalGratitude.length < 3) {
      finalGratitude.push(newGratitude.trim());
    }
    const finalLessons = [...reflection.lessons_learned];
    if (customLessonText.trim() && !finalLessons.includes(customLessonText.trim())) {
      finalLessons.push(customLessonText.trim());
    }

    const reflectionData = {
      user_id: userId,
      reflection_date: reflectionDate,
      day_summary: JSON.stringify(finalDaySummary),
      grateful_for: finalGratitude,
      lessons_learned: JSON.stringify(finalLessons),
      original_language: reflection.original_language || i18n.resolvedLanguage || i18n.language || "it",
    };

    let error;
    if (reflection.id) {
      ({ error } = await supabase
        .from("daily_reflections")
        .update(reflectionData)
        .eq("id", reflection.id));
    } else {
      const { data, error: insertError } = await supabase
        .from("daily_reflections")
        .insert(reflectionData)
        .select()
        .single();
      error = insertError;
      if (data) {
        setReflection((prev) => ({
          ...prev,
          id: data.id,
          day_summary: finalDaySummary,
          grateful_for: finalGratitude,
          lessons_learned: finalLessons,
        }));
      }
    }

    if (error) {
      toast({
        title: t("common.error"),
        description: t("evening_reflection.could_not_save"),
        variant: "destructive",
      });
    } else {
      setReflection((prev) => ({
        ...prev,
        day_summary: finalDaySummary,
        grateful_for: finalGratitude,
        lessons_learned: finalLessons,
      }));
      setCustomDayText("");
      setNewGratitude("");
      setCustomLessonText("");
      setHasUnsavedChanges(false);

      const randomMessage =
        Array.isArray(MOTIVATIONAL_MESSAGES) && MOTIVATIONAL_MESSAGES.length > 0
          ? MOTIVATIONAL_MESSAGES[Math.floor(Math.random() * MOTIVATIONAL_MESSAGES.length)]
          : "";
      if (randomMessage) {
        setMotivationMessage(randomMessage);
        setShowMotivation(true);
        setTimeout(() => setShowMotivation(false), 5000);
      }

      toast({
        title: t("evening_reflection.reflection_saved"),
        description: t("evening_reflection.reflection_saved_desc"),
      });
    }
    setSaving(false);
  };

  const daySummaryOptions = [
    { value: "productive", label: "Produttivo", icon: Zap },
    { value: "relaxing", label: "Rilassante", icon: Coffee },
    { value: "challenging", label: "Sfida", icon: Target },
    { value: "learning", label: "Imparativo", icon: Book },
    { value: "social", label: "Sociale", icon: Smile },
    { value: "mixed", label: "Misto", icon: Moon },
  ];

  const lessonsOptions = [
    { value: "patience", label: "Pazienza", icon: Moon },
    { value: "focus", label: "Focus", icon: Target },
    { value: "self_care", label: "Self-care", icon: Heart },
    { value: "gratitude", label: "Gratitudine", icon: Lightbulb },
    { value: "resilience", label: "Resilienza", icon: Zap },
    { value: "balance", label: "Equilibrio", icon: Coffee },
  ];

  const customDayTags = reflection.day_summary.filter((v) => !PRESET_DAY_SUMMARY_VALUES.includes(v));
  const customLessonTags = reflection.lessons_learned.filter((v) => !PRESET_LESSONS_VALUES.includes(v));

  const hasAnyContent =
    reflection.day_summary.length > 0 ||
    reflection.grateful_for.length > 0 ||
    reflection.lessons_learned.length > 0 ||
    customDayText.trim().length > 0 ||
    newGratitude.trim().length > 0 ||
    customLessonText.trim().length > 0;

  return (
    <section className="rounded-3xl border border-border/60 bg-card/90 shadow-sm overflow-hidden">
      {/* Calm Header */}
      <div className="px-5 sm:px-6 pt-5 pb-4 flex items-center justify-between border-b border-border/40">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[#9B5BDB]/12 flex items-center justify-center shrink-0">
            <Moon className="h-4.5 w-4.5 text-[#9B5BDB]" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground leading-tight">
              {t("evening_reflection.title")}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("evening_reflection.calm_subtitle", "Tre brevi spunti per chiudere la giornata con chiarezza")}
            </p>
          </div>
        </div>
        {hasUnsavedChanges && (
          <span className="text-xs font-medium text-amber-500 shrink-0">
            {t("common.unsaved")}
          </span>
        )}
      </div>

      <div className="px-5 sm:px-6 py-2">
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <LoadingSpinner />
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {showMotivation && (
              <div className="py-4">
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-3 animate-scale-in">
                  <PartyPopper className="h-5 w-5 text-emerald-500 shrink-0" />
                  <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
                    {motivationMessage}
                  </p>
                </div>
              </div>
            )}

            {/* 01. Day Summary */}
            <div className="py-5 space-y-3.5">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-mono font-semibold text-[#9B5BDB]/80">01</span>
                <label className="text-sm font-semibold text-foreground">
                  {t("evening_reflection.how_was_day")}
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                {daySummaryOptions.map((option) => {
                  const Icon = option.icon;
                  const isSelected = reflection.day_summary.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => toggleTag("day_summary", option.value)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-sm transition-all flex items-center gap-2 active:scale-[0.98] ${
                        isSelected
                          ? "bg-[#9B5BDB]/15 border-[#9B5BDB]/60 text-foreground font-medium"
                          : "bg-muted/35 border-border/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${isSelected ? "text-[#9B5BDB]" : ""}`} />
                      <span>{t(`evening_reflection.moods.${option.value}`, option.label)}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-[#9B5BDB]" />}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowCustomDayInput((prev) => !prev)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-sm transition-all flex items-center gap-2 active:scale-[0.98] ${
                    showCustomDayInput || customDayTags.length > 0
                      ? "bg-[#9B5BDB]/15 border-[#9B5BDB]/60 text-foreground font-medium"
                      : "bg-muted/35 border-dashed border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  <PenLine className="h-4 w-4 text-[#9B5BDB]" />
                  <span>{t("trigger_tracking.emotions.other", "Altro")}</span>
                </button>
              </div>

              {showCustomDayInput && (
                <div className="flex gap-2 pt-1 animate-fade-in">
                  <Input
                    dir="ltr"
                    placeholder={t("evening_reflection.day_placeholder", "Scrivi liberamente com'è andata...")}
                    value={customDayText}
                    onChange={(e) => {
                      setCustomDayText(e.target.value);
                      setHasUnsavedChanges(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomTag("day_summary");
                      }
                    }}
                    className="flex-1 min-w-0 h-11 rounded-xl bg-background text-base sm:text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => addCustomTag("day_summary")}
                    disabled={!customDayText.trim()}
                    className="h-11 px-3.5 rounded-xl shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {customDayTags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {customDayTags.map((customVal) => (
                    <span
                      key={customVal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#9B5BDB]/12 text-foreground text-sm border border-[#9B5BDB]/30"
                    >
                      <span className="break-words">{customVal}</span>
                      <button
                        type="button"
                        onClick={() => toggleTag("day_summary", customVal)}
                        className="text-muted-foreground hover:text-foreground p-0.5"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* 02. Gratitude */}
            <div className="py-5 space-y-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-mono font-semibold text-[#9B5BDB]/80">02</span>
                  <label className="text-sm font-semibold text-foreground">
                    {t("evening_reflection.grateful_for")}
                  </label>
                </div>
                <span className="text-xs font-mono tabular-nums text-muted-foreground">
                  {reflection.grateful_for.length}/3
                </span>
              </div>

              <div className="flex gap-2">
                <Input
                  dir="ltr"
                  placeholder={t("evening_reflection.grateful_placeholder")}
                  value={newGratitude}
                  onChange={(e) => {
                    setNewGratitude(e.target.value);
                    setHasUnsavedChanges(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addGratitude();
                    }
                  }}
                  disabled={reflection.grateful_for.length >= 3}
                  className="flex-1 min-w-0 h-11 rounded-xl bg-background text-base sm:text-sm"
                />
                <Button
                  type="button"
                  onClick={addGratitude}
                  variant="outline"
                  disabled={reflection.grateful_for.length >= 3 || !newGratitude.trim()}
                  className="h-11 px-3.5 rounded-xl shrink-0"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>

              {reflection.grateful_for.length > 0 && (
                <div className="space-y-2 pt-1">
                  {reflection.grateful_for.map((item, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-muted/40 border border-border/50 text-sm text-foreground"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Heart className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                        <span className="break-words">{item}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeGratitude(index)}
                        className="text-muted-foreground hover:text-destructive p-1 shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 03. Lessons Learned */}
            <div className="py-5 space-y-3.5">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-mono font-semibold text-[#9B5BDB]/80">03</span>
                <label className="text-sm font-semibold text-foreground">
                  {t("evening_reflection.lessons_learned")}
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                {lessonsOptions.map((option) => {
                  const Icon = option.icon;
                  const isSelected = reflection.lessons_learned.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => toggleTag("lessons_learned", option.value)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-sm transition-all flex items-center gap-2 active:scale-[0.98] ${
                        isSelected
                          ? "bg-[#9B5BDB]/15 border-[#9B5BDB]/60 text-foreground font-medium"
                          : "bg-muted/35 border-border/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${isSelected ? "text-[#9B5BDB]" : ""}`} />
                      <span>{t(`evening_reflection.lessons.${option.value}`, option.label)}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-[#9B5BDB]" />}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowCustomLessonInput((prev) => !prev)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-sm transition-all flex items-center gap-2 active:scale-[0.98] ${
                    showCustomLessonInput || customLessonTags.length > 0
                      ? "bg-[#9B5BDB]/15 border-[#9B5BDB]/60 text-foreground font-medium"
                      : "bg-muted/35 border-dashed border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  <PenLine className="h-4 w-4 text-[#9B5BDB]" />
                  <span>{t("trigger_tracking.emotions.other", "Altro")}</span>
                </button>
              </div>

              {showCustomLessonInput && (
                <div className="flex gap-2 pt-1 animate-fade-in">
                  <Input
                    dir="ltr"
                    placeholder={t("evening_reflection.lessons_placeholder", "Scrivi una lezione appresa o cosa migliorare...")}
                    value={customLessonText}
                    onChange={(e) => {
                      setCustomLessonText(e.target.value);
                      setHasUnsavedChanges(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomTag("lessons_learned");
                      }
                    }}
                    className="flex-1 min-w-0 h-11 rounded-xl bg-background text-base sm:text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => addCustomTag("lessons_learned")}
                    disabled={!customLessonText.trim()}
                    className="h-11 px-3.5 rounded-xl shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {customLessonTags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {customLessonTags.map((customVal) => (
                    <span
                      key={customVal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#9B5BDB]/12 text-foreground text-sm border border-[#9B5BDB]/30"
                    >
                      <span className="break-words">{customVal}</span>
                      <button
                        type="button"
                        onClick={() => toggleTag("lessons_learned", customVal)}
                        className="text-muted-foreground hover:text-foreground p-0.5"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Save Button */}
            <div className="py-5">
              <Button
                onClick={saveReflection}
                disabled={saving || !hasUnsavedChanges || !hasAnyContent}
                className="w-full h-12 rounded-2xl gap-2 bg-[#9B5BDB] hover:bg-[#8b4bca] text-white font-semibold shadow-soft"
              >
                {saving ? (
                  <>{t("common.saving")}</>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    {t("evening_reflection.save_reflection")}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
