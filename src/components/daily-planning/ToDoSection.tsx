import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Plus, Trash2, Edit2, Check, X, ListTodo, GripVertical } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useTranslation } from "react-i18next";
import { cleanupExpiredDailyPlanningItems } from "@/lib/dailyPlanningCleanup";
import { useDynamicTranslation } from "@/hooks/useDynamicTranslation";
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
  DraggableProvided,
  DraggableStateSnapshot,
  DraggableRubric,
} from "@hello-pangea/dnd";

interface Task {
  id: string;
  title: string;
  description: string | null;
  is_completed: boolean;
  created_at: string;
  original_language?: string | null;
}

type TaskPriority = "focus" | "standard" | "quick";

interface ToDoSectionProps {
  userId: string | undefined;
  targetDate: string;
  planningMode: "today" | "tomorrow";
}

const PRIORITIES: TaskPriority[] = ["focus", "standard", "quick"];

function getOrderStorageKey(userId: string | undefined, targetDate: string) {
  return `innerbuild_todo_order_${userId || "anon"}_${targetDate}`;
}

function loadStoredOrder(userId: string | undefined, targetDate: string): string[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(getOrderStorageKey(userId, targetDate));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function saveStoredOrder(userId: string | undefined, targetDate: string, ids: string[]) {
  if (!userId) return;
  try {
    localStorage.setItem(getOrderStorageKey(userId, targetDate), JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

export function ToDoSection({ userId, targetDate, planningMode }: ToDoSectionProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [customOrder, setCustomOrder] = useState<string[]>([]);
  const [newTask, setNewTask] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>("standard");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const dayLabel = planningMode === "today" ? t("activity_calendar.legend.today") : t("daily_planning.tomorrow");
  const dayLabelLower = dayLabel.charAt(0).toLowerCase() + dayLabel.slice(1);
  const SUGGESTED_TASKS = t("todo_section.suggested_tasks", { returnObjects: true }) as string[];

  const rawTaskTitles = useMemo(
    () => tasks.map((task) => task.title).filter((v): v is string => typeof v === "string" && v.trim().length > 0),
    [tasks]
  );
  const { display } = useDynamicTranslation(rawTaskTitles, tasks[0]?.original_language);

  const getPriority = (task: Pick<Task, "description">): TaskPriority => {
    const raw = (task.description || "").trim();
    if (raw === "__priority:focus") return "focus";
    if (raw === "__priority:quick") return "quick";
    return "standard";
  };

  const encodePriority = (priority: TaskPriority): string => `__priority:${priority}`;
  const priorityAccent: Record<TaskPriority, string> = {
    focus: "border-l-[#ff7f6e]",
    standard: "border-l-primary",
    quick: "border-l-zinc-500",
  };

  const priorityPillStyle: Record<TaskPriority, { active: string; dot: string }> = {
    focus: {
      active: "bg-[#ff7f6e]/15 text-[#e65c4a] dark:text-[#ff8f80] border-[#ff7f6e]/40",
      dot: "bg-[#ff7f6e]",
    },
    standard: {
      active: "bg-primary/15 text-primary border-primary/40",
      dot: "bg-primary",
    },
    quick: {
      active: "bg-zinc-500/15 text-foreground border-zinc-500/40",
      dot: "bg-zinc-500",
    },
  };

  const priorityTitle = (priority: TaskPriority) => {
    if (priority === "focus") {
      return t("todo_section.priority_focus_title");
    }
    if (priority === "quick") {
      return t("todo_section.priority_quick_title");
    }
    return t("todo_section.priority_standard_title");
  };

  const priorityHint = (priority: TaskPriority) => {
    if (priority === "focus") {
      return t("todo_section.priority_focus_hint");
    }
    if (priority === "quick") {
      return t("todo_section.priority_quick_hint");
    }
    return t("todo_section.priority_standard_hint");
  };

  const orderIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    customOrder.forEach((id, idx) => map.set(id, idx));
    return map;
  }, [customOrder]);

  const sortWithinGroup = (list: Task[]) => {
    return [...list].sort((a, b) => {
      const ia = orderIndexMap.get(a.id);
      const ib = orderIndexMap.get(b.id);
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });
  };

  const groupedTasks = useMemo(() => {
    const focus = sortWithinGroup(tasks.filter((task) => getPriority(task) === "focus"));
    const standard = sortWithinGroup(tasks.filter((task) => getPriority(task) === "standard"));
    const quick = sortWithinGroup(tasks.filter((task) => getPriority(task) === "quick"));
    return { focus, standard, quick };
  }, [tasks, orderIndexMap]);

  const focusTasks = groupedTasks.focus;
  const standardTasks = groupedTasks.standard;
  const quickTasks = groupedTasks.quick;

  useEffect(() => {
    if (userId) {
      setCustomOrder(loadStoredOrder(userId, targetDate));
      fetchTasks();
    }
  }, [userId, targetDate]);

  const fetchTasks = async () => {
    if (!userId) return;
    await cleanupExpiredDailyPlanningItems(userId);

    const { data, error } = await supabase
      .from("daily_tasks")
      .select("*")
      .eq("user_id", userId)
      .eq("target_date", targetDate)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Error fetching tasks:", error);
    } else {
      setTasks(data || []);
      setShowSuggestions((data || []).length === 0);
    }
    setLoading(false);
  };

  const addTask = async (title?: string) => {
    if (!userId) return;
    const taskTitle = (title ?? newTask).trim();
    if (!taskTitle) return;
    if (newTaskPriority === "focus" && focusTasks.length >= 3) {
      toast({
        title: t("todo_section.focus_limit_title"),
        description: t("todo_section.focus_limit_desc"),
      });
      return;
    }

    const { data, error } = await supabase
      .from("daily_tasks")
      .insert({
        user_id: userId,
        title: taskTitle,
        description: encodePriority(newTaskPriority),
        target_date: targetDate,
        original_language: i18n.resolvedLanguage || i18n.language || "it",
      })
      .select()
      .single();

    if (error) {
      toast({
        title: t("common.error"),
        description: t("todo_section.error_add"),
        variant: "destructive",
      });
    } else if (data) {
      const added = data as Task;
      setTasks((prev) => [...prev, added]);
      setCustomOrder((prev) => {
        const next = [...prev.filter((id) => id !== added.id), added.id];
        saveStoredOrder(userId, targetDate, next);
        return next;
      });
      setNewTask("");
      setShowSuggestions(false);
      toast({
        title: t("todo_section.task_added"),
        description: t("todo_section.plan_tomorrow", { day: dayLabelLower }),
      });
    }
  };

  const toggleTask = async (task: Task) => {
    const newCompleted = !task.is_completed;

    // Optimistic update
    setTasks((prev) => prev.map((tItem) => (tItem.id === task.id ? { ...tItem, is_completed: newCompleted } : tItem)));

    const { error } = await supabase
      .from("daily_tasks")
      .update({
        is_completed: newCompleted,
        completed_at: newCompleted ? new Date().toISOString() : null,
      })
      .eq("id", task.id);

    if (error) {
      // Revert on error
      setTasks((prev) =>
        prev.map((tItem) => (tItem.id === task.id ? { ...tItem, is_completed: task.is_completed } : tItem))
      );
      toast({
        title: t("common.error"),
        description: t("todo_section.error_update"),
        variant: "destructive",
      });
    }
  };

  const deleteTask = async (id: string) => {
    const previousTasks = tasks;
    setTasks((prev) => prev.filter((tItem) => tItem.id !== id));

    const { error } = await supabase.from("daily_tasks").delete().eq("id", id);

    if (error) {
      setTasks(previousTasks);
      toast({
        title: t("common.error"),
        description: t("todo_section.error_delete"),
        variant: "destructive",
      });
    } else {
      setCustomOrder((prev) => {
        const next = prev.filter((orderId) => orderId !== id);
        saveStoredOrder(userId, targetDate, next);
        return next;
      });
    }
  };

  const startEditing = (task: Task) => {
    setEditingId(task.id);
    setEditingTitle(task.title);
  };

  const saveEdit = async () => {
    if (!editingId || !editingTitle.trim()) return;
    const trimmed = editingTitle.trim();

    const { error } = await supabase.from("daily_tasks").update({ title: trimmed }).eq("id", editingId);

    if (error) {
      toast({
        title: t("common.error"),
        description: t("daily_planning.could_not_edit_task"),
        variant: "destructive",
      });
    } else {
      setTasks((prev) => prev.map((tItem) => (tItem.id === editingId ? { ...tItem, title: trimmed } : tItem)));
      setEditingId(null);
      setEditingTitle("");
    }
  };

  const handleDragEnd = async (result: DropResult) => {
    const { source, destination } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const sourcePriority = source.droppableId as TaskPriority;
    const destPriority = destination.droppableId as TaskPriority;

    const nextGroups: Record<TaskPriority, Task[]> = {
      focus: [...groupedTasks.focus],
      standard: [...groupedTasks.standard],
      quick: [...groupedTasks.quick],
    };

    if (sourcePriority !== destPriority && destPriority === "focus" && nextGroups.focus.length >= 3) {
      toast({
        title: t("todo_section.focus_limit_title"),
        description: t("todo_section.focus_limit_desc"),
      });
      return;
    }

    const [moved] = nextGroups[sourcePriority].splice(source.index, 1);
    if (!moved) return;

    const updatedMoved: Task =
      sourcePriority !== destPriority ? { ...moved, description: encodePriority(destPriority) } : moved;

    nextGroups[destPriority].splice(destination.index, 0, updatedMoved);

    const nextOrder = [
      ...nextGroups.focus.map((item) => item.id),
      ...nextGroups.standard.map((item) => item.id),
      ...nextGroups.quick.map((item) => item.id),
    ];

    setCustomOrder(nextOrder);
    saveStoredOrder(userId, targetDate, nextOrder);

    if (sourcePriority !== destPriority) {
      setTasks((prev) =>
        prev.map((item) =>
          item.id === moved.id ? { ...item, description: encodePriority(destPriority) } : item
        )
      );

      const { error } = await supabase
        .from("daily_tasks")
        .update({ description: encodePriority(destPriority) })
        .eq("id", moved.id);

      if (error) {
        // Revert priority change on error
        setTasks((prev) => prev.map((item) => (item.id === moved.id ? moved : item)));
        toast({
          title: t("common.error"),
          description: t("todo_section.error_update"),
          variant: "destructive",
        });
      }
    }
  };

  const completedCount = tasks.filter((tItem) => tItem.is_completed).length;
  const progressPercent = tasks.length > 0 ? (completedCount / tasks.length) * 100 : 0;

  const availableSuggestions = (Array.isArray(SUGGESTED_TASKS) ? SUGGESTED_TASKS : [])
    .filter((s) => !tasks.some((tItem) => tItem.title.toLowerCase() === s.toLowerCase()))
    .slice(0, 3);

  const allTasksComplete = tasks.length > 0 && tasks.every((tItem) => tItem.is_completed);

  const renderTaskRow = (
    task: Task,
    provided: DraggableProvided,
    snapshot: DraggableStateSnapshot,
    options?: { isClone?: boolean }
  ) => {
    const priority = getPriority(task);
    const isClone = options?.isClone ?? false;

    return (
      <div
        ref={provided.innerRef}
        {...provided.draggableProps}
        style={{
          ...provided.draggableProps.style,
          opacity: 1,
        }}
        className={`flex items-center gap-2.5 p-3 rounded-xl border border-l-2 transition-colors ${
          isClone ? "pointer-events-none" : ""
        } ${
          snapshot.isDragging
            ? "shadow-lg bg-card border-primary/40 z-50"
            : task.is_completed
              ? "bg-success/5 border-success/20"
              : "bg-muted/30 border-border/50 hover:border-border"
        } ${priorityAccent[priority]}`}
      >
        <div
          {...provided.dragHandleProps}
          className="cursor-grab active:cursor-grabbing touch-none p-1 -ml-1 text-muted-foreground/70 hover:text-foreground shrink-0"
          aria-label="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </div>

        <Checkbox
          checked={task.is_completed}
          onCheckedChange={() => toggleTask(task)}
          className="shrink-0"
        />

        {editingId === task.id ? (
          <div className="flex-1 flex items-center gap-1.5 min-w-0">
            <Input
              dir="ltr"
              value={editingTitle}
              onChange={(e) => setEditingTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveEdit();
                } else if (e.key === "Escape") {
                  setEditingId(null);
                }
              }}
              className="flex-1 min-w-0 h-9 text-base sm:text-sm rounded-lg"
              autoFocus
            />
            <Button size="icon" variant="ghost" onClick={saveEdit} className="h-8 w-8 shrink-0">
              <Check className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" onClick={() => setEditingId(null)} className="h-8 w-8 shrink-0">
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <>
            <span
              className={`flex-1 min-w-0 text-sm break-words leading-snug ${
                task.is_completed ? "line-through text-muted-foreground" : "text-foreground"
              }`}
            >
              {display(task.title)}
            </span>
            <div className="flex gap-0.5 shrink-0">
              <Button size="icon" variant="ghost" onClick={() => startEditing(task)} className="h-8 w-8">
                <Edit2 className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => deleteTask(task.id)}
                className="h-8 w-8 text-destructive hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderGroup = (priority: TaskPriority, list: Task[], emptyKey: string) => (
    <div key={priority} className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground/80">
          {priorityTitle(priority)}
        </p>
        {priority === "focus" && (
          <span className="text-[11px] font-medium text-muted-foreground/80">{list.length}/3</span>
        )}
      </div>

      <Droppable
        droppableId={priority}
        renderClone={(provided, snapshot, rubric: DraggableRubric) => {
          const item = list[rubric.source.index];
          return item ? renderTaskRow(item, provided, snapshot, { isClone: true }) : null;
        }}
      >
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={`space-y-2 border-t border-border/40 pt-2 min-h-[36px] rounded-lg transition-colors ${
              snapshot.isDraggingOver ? "bg-primary/5 ring-1 ring-primary/20 px-1.5 pb-1.5" : ""
            }`}
          >
            {list.length > 0 ? (
              list.map((task, index) => (
                <Draggable key={task.id} draggableId={task.id} index={index}>
                  {(dragProvided, dragSnapshot) => renderTaskRow(task, dragProvided, dragSnapshot)}
                </Draggable>
              ))
            ) : (
              <p className="text-xs text-muted-foreground/70 py-1">{t(emptyKey)}</p>
            )}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </div>
  );

  return (
    <Card className={`glass shadow-card animate-slide-up ${allTasksComplete ? "ring-2 ring-success/50" : ""}`}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <div className={`p-2 rounded-lg ${allTasksComplete ? "bg-success/20" : "bg-primary/10"}`}>
              <ListTodo className={`h-5 w-5 ${allTasksComplete ? "text-success" : "text-primary"}`} />
            </div>
            {t("todo_section.title", { day: dayLabelLower })}
          </CardTitle>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span className="font-semibold text-primary">{completedCount}</span>
            <span>/</span>
            <span>{tasks.length}</span>
          </div>
        </div>
        {tasks.length > 0 && (
          <div className="mt-3">
            <Progress value={progressPercent} className={`h-2 ${allTasksComplete ? "[&>div]:bg-success" : ""}`} />
            <p className="text-xs text-muted-foreground mt-1 text-right">
              {Math.round(progressPercent)}% {t("todo_section.tasks_done")}
            </p>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {showSuggestions && availableSuggestions.length > 0 && (
          <div className="p-3 rounded-xl bg-primary/5 border border-primary/10">
            <p className="text-xs font-medium text-muted-foreground mb-2">
              {t("todo_section.quick_add_suggestions")}
            </p>
            <div className="flex flex-wrap gap-2">
              {availableSuggestions.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => addTask(suggestion)}
                  className="text-xs h-8 rounded-lg"
                >
                  <Plus className="h-3 w-3 mr-1" />
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        )}

        {/* Mobile-first composer: full-width input on top, priority pills + Add button below */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addTask();
          }}
          className="space-y-2.5"
        >
          <Input
            dir="ltr"
            type="text"
            autoComplete="off"
            autoCorrect="on"
            enterKeyHint="done"
            placeholder={t("todo_section.add_task")}
            value={newTask}
            onChange={(e) => setNewTask(e.target.value)}
            className="w-full min-w-0 h-11 rounded-xl text-base sm:text-sm bg-background px-3.5"
          />

          <div className="flex items-center gap-2">
            <div className="grid grid-cols-3 gap-1.5 flex-1 min-w-0" role="radiogroup" aria-label="Task priority">
              {PRIORITIES.map((priority) => {
                const isSelected = newTaskPriority === priority;
                return (
                  <button
                    key={priority}
                    type="button"
                    onClick={() => setNewTaskPriority(priority)}
                    title={priorityHint(priority)}
                    className={`h-10 px-2 rounded-xl border text-xs font-semibold transition-all flex items-center justify-center gap-1.5 truncate ${
                      isSelected
                        ? priorityPillStyle[priority].active
                        : "bg-muted/40 border-border/60 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full shrink-0 ${priorityPillStyle[priority].dot}`} />
                    <span className="truncate">{priorityTitle(priority)}</span>
                  </button>
                );
              })}
            </div>

            <Button
              type="submit"
              disabled={!newTask.trim()}
              className="h-10 px-3.5 rounded-xl shrink-0 gap-1.5 font-semibold"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden xs:inline sm:inline">{t("common.add", "Aggiungi")}</span>
            </Button>
          </div>
        </form>

        <div className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-4">
              <LoadingSpinner />
            </div>
          ) : tasks.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <ListTodo className="h-10 w-10 mx-auto mb-2 opacity-50" />
              <p>{t("todo_section.no_tasks")}</p>
              <p className="text-sm">{t("todo_section.add_goals", { day: dayLabelLower })}</p>
            </div>
          ) : (
            <DragDropContext onDragEnd={handleDragEnd}>
              <div className="space-y-4">
                {renderGroup("focus", focusTasks, "todo_section.empty_focus")}
                {renderGroup("standard", standardTasks, "todo_section.empty_standard")}
                {renderGroup("quick", quickTasks, "todo_section.empty_quick")}
              </div>
            </DragDropContext>
          )}
        </div>
      </CardContent>
    </Card>
  );
}