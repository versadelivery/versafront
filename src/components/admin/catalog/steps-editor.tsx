"use client";

import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import { DndContext, DragEndEvent, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, GripVertical, ImagePlus, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { shrinkImage } from "@/lib/shrink-image";
import { fixImageUrl } from "@/utils/image-url";

export interface StepOption {
  uid: string;
  id?: string;
  name: string;
  price: string;
  description: string;
  // Inativa = fica salva mas some da vitrine/PDV (ex.: faltou no estoque)
  active: boolean;
  // Foto exibida (salva ou recém-escolhida)
  imageUrl?: string | null;
  imageSignedId?: string | null;
  // O que enviar: undefined = não mexe, "" = remove, File = nova, texto = copia foto já salva
  image?: File | string;
}

type OptionPhoto = Pick<StepOption, "imageUrl" | "imageSignedId" | "image">;

export interface Step {
  uid: string;
  id?: string;
  name: string;
  // Texto exibido apenas no catálogo/vitrine para orientar o cliente (nunca sai na comanda)
  description: string;
  // Título que sai na comanda para esta etapa (vazio = nome da etapa, 0 = não imprime o rótulo)
  printLabel: string;
  // Liga/desliga a etapa inteira na comanda (inclusive a opção escolhida)
  includeInPrint: boolean;
  required: boolean;
  options: StepOption[];
}

export type AssemblyMode = "sum" | "highest";

let counter = 0;
const uid = () => `s${++counter}`;

export const newOption = (name = "", price = "", id?: string, description = "", active = true, photo: OptionPhoto = {}): StepOption => ({ uid: uid(), id, name, price, description, active, ...photo });
export const newStep = (): Step => ({ uid: uid(), name: "", description: "", printLabel: "", includeInPrint: true, required: true, options: [newOption()] });

interface ApiOption { id: string; attributes: { name: string; description?: string | null; active?: boolean; price?: string | number | null; image_url?: string | null; image_signed_id?: string | null } }
interface ApiStep { id: string; attributes: { name: string; description?: string | null; print_label?: string | null; include_in_print?: boolean; required?: boolean; options?: { data?: ApiOption[] } } }

// Converte a resposta da API (JSON:API) em etapas editáveis, já na ordem salva
export function stepsFromApi(data: ApiStep[] | undefined): Step[] {
  if (!data?.length) return [newStep()];
  return data.map((step) => ({
    uid: uid(),
    id: step.id,
    name: step.attributes.name,
    description: step.attributes.description ?? "",
    printLabel: step.attributes.print_label ?? "",
    includeInPrint: step.attributes.include_in_print !== false,
    required: step.attributes.required ?? true,
    options: step.attributes.options?.data?.length
      ? step.attributes.options.data.map((o) =>
          newOption(o.attributes.name, o.attributes.price ? parseFloat(String(o.attributes.price)).toFixed(2).replace(".", ",") : "", o.id, o.attributes.description ?? "", o.attributes.active !== false, { imageUrl: fixImageUrl(o.attributes.image_url), imageSignedId: o.attributes.image_signed_id })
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

interface OptionsEditorProps {
  options: StepOption[];
  onChange: (options: StepOption[]) => void;
  // Quantas opções precisam sobrar (etapa: 1; lista de adicionais: 0)
  minOptions?: number;
  label?: string;
  addLabel?: string;
  // Campo opcional de descrição por opção (só existe nas etapas de montagem)
  withDescription?: boolean;
  // Foto por opção: só nas etapas de montagem, com a chave do item ligada
  withImage?: boolean;
  // +1 quando uma foto começa a ser reduzida, -1 quando termina (o modal trava o salvar)
  onPhotoBusy?: (delta: 1 | -1) => void;
}

// Última linha do cartão da opção: adicionar, trocar ou remover a foto
function OptionPhotoField({ option, onPatch, onBusy }: { option: StepOption; onPatch: (patch: OptionPhoto) => void; onBusy?: (delta: 1 | -1) => void }) {
  const [busy, setBusy] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const name = option.name.trim() || "opção";

  const pick = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*,.heic,.heif";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setBusy(true);
      onBusy?.(1);
      try {
        const image = await shrinkImage(file);
        onPatch({ image, imageUrl: URL.createObjectURL(image) });
      } catch (error) {
        toast.error((error as Error).message);
      } finally {
        setBusy(false);
        onBusy?.(-1);
      }
    };
    input.click();
  };

  return (
    <div className="col-start-2 -col-end-1 row-start-4 flex flex-wrap items-center gap-2">
      {busy ? (
        <span role="status" className="flex h-11 items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Preparando foto...
        </span>
      ) : option.imageUrl ? (
        <>
          {failedUrl === option.imageUrl ? (
            <span className="text-xs text-muted-foreground">Foto escolhida</span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={option.imageUrl} alt="" onError={() => setFailedUrl(option.imageUrl!)} className="h-14 w-14 rounded-md border bg-gray-50 object-contain" />
          )}
          <Button type="button" variant="outline" className="h-11" onClick={pick} aria-label={`Trocar foto de ${name}`}>Trocar</Button>
          <Button type="button" variant="ghost" className="h-11 text-destructive" onClick={() => onPatch({ image: "", imageUrl: null, imageSignedId: null })} aria-label={`Remover foto de ${name}`}>Remover</Button>
        </>
      ) : (
        <Button type="button" variant="outline" className="h-11 border-dashed" onClick={pick} aria-label={`Adicionar foto de ${name}`}>
          <ImagePlus className="h-4 w-4" /> Adicionar foto
        </Button>
      )}
    </div>
  );
}

// Lista de opções (nome + preço) arrastável, usada nas etapas de montagem e nas listas de adicionais
export function OptionsEditor({ options, onChange, minOptions = 1, label = "Opções", addLabel = "Nova opção", withDescription = false, withImage = false, onPhotoBusy }: OptionsEditorProps) {
  const sensors = useListSensors();
  const canRemove = options.length > minOptions;
  // A foto chega depois (redução assíncrona): monta a partir da lista atual, sem perder o que foi digitado no meio
  const optionsRef = useRef(options);
  optionsRef.current = options;
  // Etapa excluída ou modal fechado durante a redução: a foto atrasada não pode reescrever o formulário
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const patch = (optionUid: string, p: Partial<StepOption>) => {
    if (!mounted.current) return;
    // Atualiza a ref já: duas fotos podem terminar antes do próximo render
    optionsRef.current = optionsRef.current.map((o) => (o.uid === optionUid ? { ...o, ...p } : o));
    onChange(optionsRef.current);
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = options.findIndex((o) => o.uid === e.active.id);
    const to = options.findIndex((o) => o.uid === e.over!.id);
    if (from >= 0 && to >= 0) onChange(arrayMove(options, from, to));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{label} ({options.length})</p>
        {options.length > 1 && (
          <button
            type="button"
            className="text-sm text-primary hover:underline"
            onClick={() => onChange([...options].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })))}
          >
            Ordenar A–Z
          </button>
        )}
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={options.map((o) => o.uid)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2.5">
            {options.map((option) => (
              <SortableRow key={option.uid} id={option.uid} className="grid grid-cols-[auto_minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)_8rem_auto] items-center gap-2 rounded-lg border border-gray-200 bg-white p-2">
                {(handle) => (
                  <>
                    {handle}
                    <Input
                      value={option.name}
                      onChange={(e) => patch(option.uid, { name: e.target.value })}
                      placeholder="Nome da opção"
                      aria-label="Nome da opção"
                      className={cn("h-10 min-w-0 col-start-2", !option.active && "opacity-50")}
                    />
                    {withDescription && (
                      <Input
                        value={option.description}
                        onChange={(e) => patch(option.uid, { description: e.target.value })}
                        placeholder="Descrição (opcional, ex.: metade da ave)"
                        aria-label="Descrição da opção"
                        className="h-9 min-w-0 col-start-2 col-span-2 row-start-3 sm:col-span-3 text-sm"
                      />
                    )}
                    <div className="relative col-start-2 col-span-2 row-start-2 sm:col-span-1 sm:col-start-3 sm:row-start-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
                      <Input
                        value={option.price}
                        inputMode="numeric"
                        onChange={(e) => patch(option.uid, { price: formatPrice(e.target.value) })}
                        placeholder="0,00"
                        aria-label="Preço da opção"
                        className="h-10 pl-9"
                      />
                    </div>
                    <div className="col-start-3 row-start-1 sm:col-start-4 flex items-center gap-1">
                    {withDescription && (
                      <Switch
                        checked={option.active}
                        onCheckedChange={(active) => patch(option.uid, { active })}
                        aria-label={option.active ? "Opção ativa" : "Opção inativa"}
                        title={option.active ? "Ativa: aparece para o cliente. Desative se faltar no estoque." : "Inativa: não aparece para o cliente"}
                      />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 shrink-0"
                      title="Excluir opção"
                      aria-label="Excluir opção"
                      disabled={!canRemove}
                      onClick={() => onChange(options.filter((o) => o.uid !== option.uid))}
                    >
                      <Trash2 className={cn("h-4 w-4", canRemove ? "text-destructive" : "text-muted-foreground/30")} />
                    </Button>
                    </div>
                    {withImage && <OptionPhotoField option={option} onPatch={(p) => patch(option.uid, p)} onBusy={onPhotoBusy} />}
                  </>
                )}
              </SortableRow>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <button
        type="button"
        onClick={() => onChange([...options, newOption()])}
        className="w-full rounded-lg border border-dashed border-gray-300 bg-white py-2.5 flex items-center justify-center gap-1.5 text-sm text-primary hover:bg-gray-50 transition-colors"
      >
        <Plus className="h-4 w-4" /> {addLabel}
      </button>
    </div>
  );
}

// Campo "título na comanda": vazio imprime o padrão, texto imprime o texto, 0 não imprime o título
export function PrintLabelField({
  value,
  onChange,
  defaultLabel,
  label = "Título na comanda",
  helperText = "Vazio: imprime o mesmo do catálogo. Digite 0 para não imprimir o título. O cliente também lê a comanda.",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  defaultLabel: string;
  label?: string;
  helperText?: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={defaultLabel ? `Padrão: ${defaultLabel}` : "Padrão"} aria-label={label} maxLength={60} className="h-10 bg-white" />
      <p className="text-xs text-muted-foreground">{helperText}</p>
    </div>
  );
}

interface StepsEditorProps {
  steps: Step[];
  onChange: (steps: Step[]) => void;
  mode: AssemblyMode;
  onModeChange: (mode: AssemblyMode) => void;
  assemblyLabel: string;
  onAssemblyLabelChange: (value: string) => void;
  error?: string;
  // Chave "Possui imagens nas etapas?" do item
  withImages: boolean;
  onPhotoBusy: (delta: 1 | -1) => void;
}

export function StepsEditor({ steps, onChange, mode, onModeChange, assemblyLabel, onAssemblyLabelChange, error, withImages, onPhotoBusy }: StepsEditorProps) {
  const sensors = useListSensors();

  // Mesmo motivo do optionsRef: a foto chega depois
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const patchStep = (stepUid: string, patch: Partial<Step>) => {
    stepsRef.current = stepsRef.current.map((s) => (s.uid === stepUid ? { ...s, ...patch } : s));
    onChange(stepsRef.current);
  };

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
      description: original.description,
      printLabel: original.printLabel,
      includeInPrint: original.includeInPrint,
      required: original.required,
      options: original.options.map((o) =>
        newOption(o.name, o.price, undefined, o.description, o.active, { imageUrl: o.imageUrl, image: o.image === "" ? undefined : o.image ?? o.imageSignedId ?? undefined })
      ),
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
          <SelectTrigger className="h-11 w-full cursor-pointer border-input bg-gray-100 hover:bg-gray-200/70 hover:border-primary/60"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="sum">Somar os valores das opções</SelectItem>
            <SelectItem value="highest">Maior valor × quantidade de etapas</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Ex.: R$ 26 + R$ 22 ou R$ 26 × 2.</p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <PrintLabelField value={assemblyLabel} onChange={onAssemblyLabelChange} defaultLabel="Montagem" label="Título da montagem na comanda" />
      </div>

      <p className="text-xs text-muted-foreground">Arraste pela alça para reordenar. Etapas ou opções vazias serão ignoradas ao salvar.</p>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onStepsDragEnd}>
        <SortableContext items={steps.map((s) => s.uid)} strategy={verticalListSortingStrategy}>
          <div className="space-y-5">
            {steps.map((step, stepIndex) => (
              <SortableRow key={step.uid} id={step.uid} className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 sm:p-4 space-y-4">
                {(stepHandle) => (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Nome da etapa (aparece na comanda)</label>
                      <div className="flex items-center gap-2">
                        {stepHandle}
                        <Input
                          value={step.name}
                          onChange={(e) => patchStep(step.uid, { name: e.target.value })}
                          placeholder="Ex.: Montagem, Preparo, Corte"
                          aria-label="Nome da etapa (aparece na comanda)"
                          className="h-11 flex-1 bg-white text-base font-medium"
                        />
                        <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" title="Duplicar etapa" aria-label="Duplicar etapa" onClick={() => duplicateStep(stepIndex)}>
                          <Copy className="h-4 w-4 text-muted-foreground" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" title="Excluir etapa" aria-label="Excluir etapa" disabled={steps.length <= 1} onClick={() => onChange(steps.filter((s) => s.uid !== step.uid))}>
                          <Trash2 className={cn("h-4 w-4", steps.length <= 1 ? "text-muted-foreground/30" : "text-destructive")} />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Descrição da etapa (aparece só no catálogo)</label>
                      <Input
                        value={step.description}
                        onChange={(e) => patchStep(step.uid, { description: e.target.value })}
                        placeholder="Ex.: Escolha sua opção preferida (opcional)"
                        aria-label="Descrição da etapa (aparece só no catálogo)"
                        maxLength={500}
                        className="h-10 bg-white"
                      />
                      <p className="text-xs text-muted-foreground">Opcional. Ajuda o cliente no cardápio e nunca sai impressa na comanda.</p>
                    </div>

                    <PrintLabelField
                      value={step.printLabel}
                      onChange={(printLabel) => patchStep(step.uid, { printLabel })}
                      defaultLabel={step.name.trim() || "nome da etapa"}
                      label="Título da etapa na comanda"
                      helperText="Vazio: imprime o nome da etapa. Digite 0 para não imprimir o nome da etapa. O cliente também lê a comanda."
                    />

                    <div className="space-y-2 rounded-lg border border-gray-200 bg-white px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium">Incluir na impressão</span>
                        <Switch
                          checked={step.includeInPrint}
                          onCheckedChange={(v) => patchStep(step.uid, { includeInPrint: v })}
                          aria-label="Incluir etapa na impressão"
                        />
                      </div>
                      {!step.includeInPrint && (
                        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                          A escolha do cliente nesta etapa não vai aparecer na comanda.
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-white px-4 py-3">
                      <span className="text-sm font-medium">Etapa obrigatória</span>
                      <Switch checked={step.required} onCheckedChange={(v) => patchStep(step.uid, { required: v })} />
                    </div>

                    <OptionsEditor options={step.options} onChange={(options) => patchStep(step.uid, { options })} minOptions={1} withDescription withImage={withImages} onPhotoBusy={onPhotoBusy} />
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
