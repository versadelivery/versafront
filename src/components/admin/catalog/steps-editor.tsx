"use client";

import { CSSProperties, ReactNode } from "react";
import { DndContext, DragEndEvent, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface StepOption {
  uid: string;
  id?: string;
  name: string;
  price: string;
}

export interface Step {
  uid: string;
  id?: string;
  name: string;
  required: boolean;
  options: StepOption[];
}

export type AssemblyMode = "sum" | "highest";

let counter = 0;
const uid = () => `s${++counter}`;

export const newOption = (name = "", price = "", id?: string): StepOption => ({ uid: uid(), id, name, price });
export const newStep = (): Step => ({ uid: uid(), name: "", required: true, options: [newOption()] });

interface ApiOption { id: string; attributes: { name: string; price?: string | number | null } }
interface ApiStep { id: string; attributes: { name: string; required?: boolean; options?: { data?: ApiOption[] } } }

// Converte a resposta da API (JSON:API) em etapas editáveis, já na ordem salva
export function stepsFromApi(data: ApiStep[] | undefined): Step[] {
  if (!data?.length) return [newStep()];
  return data.map((step) => ({
    uid: uid(),
    id: step.id,
    name: step.attributes.name,
    required: step.attributes.required ?? true,
    options: step.attributes.options?.data?.length
      ? step.attributes.options.data.map((o) =>
          newOption(o.attributes.name, o.attributes.price ? parseFloat(String(o.attributes.price)).toFixed(2).replace(".", ",") : "", o.id)
        )
      : [newOption()],
  }));
}

const formatPrice = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  return (parseInt(digits, 10) / 100).toFixed(2).replace(".", ",");
};

// Item arrastável: entrega a "alça" (props do drag) para quem renderiza
function SortableRow({ id, className, children }: { id: string; className?: string; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform ? { ...transform, x: 0, scaleX: 1, scaleY: 1 } : null),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      aria-label="Arrastar para reordenar"
      className="touch-none shrink-0 cursor-grab active:cursor-grabbing rounded-md p-1.5 text-muted-foreground/60 hover:text-foreground hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-primary"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="h-5 w-5" />
    </button>
  );
  return (
    <div ref={setNodeRef} style={style} className={cn(className, isDragging && "shadow-lg ring-2 ring-primary/30 opacity-95")}>
      {children(handle)}
    </div>
  );
}

function useListSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
}

interface StepsEditorProps {
  steps: Step[];
  onChange: (steps: Step[]) => void;
  mode: AssemblyMode;
  onModeChange: (mode: AssemblyMode) => void;
  error?: string;
}

export function StepsEditor({ steps, onChange, mode, onModeChange, error }: StepsEditorProps) {
  const sensors = useListSensors();

  const patchStep = (stepUid: string, patch: Partial<Step>) =>
    onChange(steps.map((s) => (s.uid === stepUid ? { ...s, ...patch } : s)));

  const patchOptions = (stepUid: string, fn: (options: StepOption[]) => StepOption[]) =>
    onChange(steps.map((s) => (s.uid === stepUid ? { ...s, options: fn(s.options) } : s)));

  const reorder = <T extends { uid: string }>(list: T[], e: DragEndEvent): T[] | null => {
    if (!e.over || e.active.id === e.over.id) return null;
    const from = list.findIndex((x) => x.uid === e.active.id);
    const to = list.findIndex((x) => x.uid === e.over!.id);
    return from < 0 || to < 0 ? null : arrayMove(list, from, to);
  };

  const onStepsDragEnd = (e: DragEndEvent) => {
    const next = reorder(steps, e);
    if (next) onChange(next);
  };

  const duplicateStep = (index: number) => {
    const original = steps[index];
    const copy: Step = {
      uid: uid(),
      name: original.name ? `${original.name} (cópia)` : "",
      required: original.required,
      options: original.options.map((o) => newOption(o.name, o.price)),
    };
    const next = [...steps];
    next.splice(index + 1, 0, copy);
    onChange(next);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2">
        <label className="text-sm font-medium text-muted-foreground">Forma de cobrança da montagem</label>
        <Select value={mode} onValueChange={(v: AssemblyMode) => onModeChange(v)}>
          <SelectTrigger className="h-11 w-full cursor-pointer border-gray-300 bg-gray-100 hover:bg-gray-200/70 hover:border-primary/60"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="sum">Somar os valores das opções</SelectItem>
            <SelectItem value="highest">Maior valor × quantidade de etapas</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Ex.: R$ 26 + R$ 22 ou R$ 26 × 2.</p>
      </div>

      <p className="text-xs text-muted-foreground">Arraste pela alça para reordenar. Etapas ou opções vazias serão ignoradas ao salvar.</p>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onStepsDragEnd}>
        <SortableContext items={steps.map((s) => s.uid)} strategy={verticalListSortingStrategy}>
          <div className="space-y-5">
            {steps.map((step, stepIndex) => (
              <SortableRow key={step.uid} id={step.uid} className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 sm:p-4 space-y-4">
                {(stepHandle) => (
                  <>
                    <div className="flex items-center gap-2">
                      {stepHandle}
                      <Input
                        value={step.name}
                        onChange={(e) => patchStep(step.uid, { name: e.target.value })}
                        placeholder="Nome da etapa (ex: Escolha o pão)"
                        aria-label="Nome da etapa"
                        className="h-11 flex-1 bg-white text-base font-medium"
                      />
                      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" title="Duplicar etapa" aria-label="Duplicar etapa" onClick={() => duplicateStep(stepIndex)}>
                        <Copy className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" title="Excluir etapa" aria-label="Excluir etapa" disabled={steps.length <= 1} onClick={() => onChange(steps.filter((s) => s.uid !== step.uid))}>
                        <Trash2 className={cn("h-4 w-4", steps.length <= 1 ? "text-muted-foreground/30" : "text-destructive")} />
                      </Button>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-white px-4 py-3">
                      <span className="text-sm font-medium">Etapa obrigatória</span>
                      <Switch checked={step.required} onCheckedChange={(v) => patchStep(step.uid, { required: v })} />
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold">Opções ({step.options.length})</p>
                        {step.options.length > 1 && (
                          <button
                            type="button"
                            className="text-sm text-primary hover:underline"
                            onClick={() => patchOptions(step.uid, (opts) => [...opts].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })))}
                          >
                            Ordenar A–Z
                          </button>
                        )}
                      </div>

                      <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={(e) => {
                          const next = reorder(step.options, e);
                          if (next) patchStep(step.uid, { options: next });
                        }}
                      >
                        <SortableContext items={step.options.map((o) => o.uid)} strategy={verticalListSortingStrategy}>
                          <div className="space-y-2.5">
                            {step.options.map((option) => (
                              <SortableRow key={option.uid} id={option.uid} className="grid grid-cols-[auto_minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)_8rem_auto] items-center gap-2 rounded-lg border border-gray-200 bg-white p-2">
                                {(optionHandle) => (
                                  <>
                                    {optionHandle}
                                    <Input
                                      value={option.name}
                                      onChange={(e) => patchOptions(step.uid, (opts) => opts.map((o) => (o.uid === option.uid ? { ...o, name: e.target.value } : o)))}
                                      placeholder="Nome da opção"
                                      aria-label="Nome da opção"
                                      className="h-10 min-w-0 col-start-2"
                                    />
                                    <div className="relative col-start-2 col-span-2 row-start-2 sm:col-span-1 sm:col-start-3 sm:row-start-1">
                                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
                                      <Input
                                        value={option.price}
                                        inputMode="numeric"
                                        onChange={(e) => patchOptions(step.uid, (opts) => opts.map((o) => (o.uid === option.uid ? { ...o, price: formatPrice(e.target.value) } : o)))}
                                        placeholder="0,00"
                                        aria-label="Preço da opção"
                                        className="h-10 pl-9"
                                      />
                                    </div>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-10 w-10 shrink-0 col-start-3 row-start-1 sm:col-start-4"
                                      title="Excluir opção"
                                      aria-label="Excluir opção"
                                      disabled={step.options.length <= 1}
                                      onClick={() => patchOptions(step.uid, (opts) => opts.filter((o) => o.uid !== option.uid))}
                                    >
                                      <Trash2 className={cn("h-4 w-4", step.options.length <= 1 ? "text-muted-foreground/30" : "text-destructive")} />
                                    </Button>
                                  </>
                                )}
                              </SortableRow>
                            ))}
                          </div>
                        </SortableContext>
                      </DndContext>

                      <button
                        type="button"
                        onClick={() => patchOptions(step.uid, (opts) => [...opts, newOption()])}
                        className="w-full rounded-lg border border-dashed border-gray-300 bg-white py-2.5 flex items-center justify-center gap-1.5 text-sm text-primary hover:bg-gray-50 transition-colors"
                      >
                        <Plus className="h-4 w-4" /> Nova opção
                      </button>
                    </div>
                  </>
                )}
              </SortableRow>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <button
        type="button"
        onClick={() => onChange([...steps, newStep()])}
        className="w-full rounded-xl border border-dashed border-gray-300 py-3 flex items-center justify-center gap-2 text-sm font-medium text-primary hover:bg-muted/30 transition-colors"
      >
        <Plus className="h-4 w-4" /> Nova etapa
      </button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
