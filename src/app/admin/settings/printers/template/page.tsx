'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowLeft, GripVertical, Plus, Printer, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePrinterConfig } from '@/hooks/use-printer-config';
import { updatePrinterConfig } from '@/services/printer-config';
import {
  ReceiptTemplateField,
  ReceiptTemplateGroup,
  RECEIPT_TEMPLATE_FIELDS,
} from '@/utils/receipt-template';

const sections: { key: ReceiptTemplateGroup; label: string; note: string }[] = [
  { key: 'before_items', label: 'Cabeçalho', note: 'Antes da lista de produtos' },
  { key: 'item_fields', label: 'Dados de cada item', note: 'Repetido para cada produto' },
  { key: 'after_items', label: 'Final do cupom', note: 'Observações, valores e pagamento' },
];

function SortableField({ field, label, onRemove }: { field: ReceiptTemplateField; label: string; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 border-b border-gray-100 py-3 ${isDragging ? 'bg-white opacity-60' : ''}`}
    >
      <button type="button" className="touch-none cursor-grab text-gray-400 active:cursor-grabbing" aria-label={`Arrastar ${label}`} {...attributes} {...listeners}>
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="min-w-0 flex-1 text-sm text-gray-900">{label}</span>
      <button type="button" onClick={onRemove} className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-700" aria-label={`Remover ${label}`}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

export default function PrinterTemplateSettingsPage() {
  const { config, loading } = usePrinterConfig();
  const [draft, setDraft] = useState(config);
  const [mode, setMode] = useState<'summary' | 'complete'>('summary');
  const [group, setGroup] = useState<ReceiptTemplateGroup>('before_items');
  const [saving, setSaving] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => setDraft(config), [config]);

  const configKey = mode === 'summary' ? 'summary_template' : 'complete_template';
  const fields = draft[configKey][group];
  const fieldOptions = RECEIPT_TEMPLATE_FIELDS[group];
  const selectedOptions = useMemo(() => fields.map(key => fieldOptions.find(field => field.key === key)).filter(Boolean), [fields, fieldOptions]);
  const addableFields = fieldOptions.filter(option => !fields.includes(option.key));
  const selectedSection = sections.find(section => section.key === group)!;

  const setFields = (next: ReceiptTemplateField[]) => {
    setDraft(current => ({
      ...current,
      [configKey]: { ...current[configKey], [group]: next },
    }));
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = fields.indexOf(active.id as ReceiptTemplateField);
    const to = fields.indexOf(over.id as ReceiptTemplateField);
    if (from >= 0 && to >= 0) setFields(arrayMove(fields, from, to));
  };

  const save = async () => {
    try {
      setSaving(true);
      setDraft(await updatePrinterConfig(draft));
      toast.success('Modelos de impressão salvos');
    } catch {
      toast.error('Não foi possível salvar os modelos');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <Link href="/admin/settings/printers" className="rounded p-2 text-gray-600 hover:bg-gray-100" aria-label="Voltar para impressoras"><ArrowLeft className="h-4 w-4" /></Link>
            <Printer className="h-5 w-5 text-gray-700" />
            <div><h1 className="text-lg font-semibold text-gray-900">Modelos de impressão</h1><p className="text-xs text-gray-500">Os ajustes valem para o app e para o Conector Versa.</p></div>
          </div>
          <Button onClick={save} disabled={loading || saving}><Save className="mr-2 h-4 w-4" />{saving ? 'Salvando...' : 'Salvar modelos'}</Button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Tipo de cupom">
          {([['summary', 'Resumido'], ['complete', 'Completo']] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={mode === value} onClick={() => setMode(value)} className={`border-b-2 px-3 py-2 text-sm font-medium ${mode === value ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-900'}`}>
              {label}
            </button>
          ))}
        </div>

        <nav className="grid grid-cols-1 border-y border-gray-200 bg-white sm:grid-cols-3" aria-label="Seções do modelo">
          {sections.map((item, index) => <button key={item.key} type="button" onClick={() => setGroup(item.key)} className={`flex items-center gap-3 px-4 py-3 text-left ${index ? 'border-t border-gray-200 sm:border-l sm:border-t-0' : ''} ${group === item.key ? 'bg-gray-50' : 'hover:bg-gray-50'}`}>
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${group === item.key ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600'}`}>{index + 1}</span>
            <span><span className="block text-sm font-medium text-gray-900">{item.label}</span><span className="block text-xs text-gray-500">{item.note}</span></span>
          </button>)}
        </nav>

        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.75fr)]">
          <section>
            <h2 className="text-base font-semibold text-gray-900">Campos incluídos</h2>
            <p className="mt-1 text-sm text-gray-500">Arraste pelo ícone para mudar a ordem. Remova pelo botão ao lado.</p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={fields} strategy={verticalListSortingStrategy}>
                <div className="mt-3 border-t border-gray-200 bg-white px-3">
                  {selectedOptions.length ? selectedOptions.map(option => option && <SortableField key={option.key} field={option.key} label={option.label} onRemove={() => setFields(fields.filter(field => field !== option.key))} />) : <p className="py-5 text-sm text-gray-500">Nenhum campo nesta seção.</p>}
                </div>
              </SortableContext>
            </DndContext>

            <div className="mt-6">
              <h3 className="text-sm font-semibold text-gray-900">Adicionar à seção</h3>
              <div className="mt-2 divide-y divide-gray-100 border-y border-gray-200 bg-white px-3">
                {addableFields.length ? addableFields.map(option => <div key={option.key} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm text-gray-700">{option.label}</span>
                  <button type="button" onClick={() => setFields([...fields, option.key])} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50"><Plus className="h-3.5 w-3.5" />Adicionar</button>
                </div>) : <p className="py-3 text-sm text-gray-500">Todos os campos disponíveis já foram adicionados.</p>}
              </div>
            </div>
          </section>

          <aside>
            <div className="flex items-center justify-between"><h2 className="text-base font-semibold text-gray-900">Ordem atual</h2><span className="text-xs text-gray-500">{mode === 'summary' ? 'Resumido' : 'Completo'}</span></div>
            <p className="mt-1 text-sm text-gray-500">Prévia da posição dos campos em “{selectedSection.label}”.</p>
            <div className="mt-3 border-y border-gray-200 bg-white px-4 py-2">
              {selectedOptions.length ? selectedOptions.map((option, index) => option && <div key={option.key} className="flex items-center gap-3 border-b border-dashed border-gray-200 py-3 last:border-0">
                <span className="w-5 text-right text-xs tabular-nums text-gray-400">{index + 1}</span><span className="min-w-0 flex-1 truncate text-sm text-gray-800">{option.label}</span>{index < selectedOptions.length - 1 && <ArrowDown className="h-3.5 w-3.5 text-gray-300" />}
              </div>) : <p className="py-4 text-sm text-gray-500">Esta seção ficará vazia.</p>}
            </div>
            <p className="mt-3 text-xs leading-5 text-gray-500">Campos sem informação no pedido são omitidos automaticamente da impressão.</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
