"use client";

import ProtectedRoute from "@/components/protected-route";
import { useCallback, useEffect, useMemo, useState } from "react";
import GroupModal from "@/components/admin/catalog/group-modal-create";
import { NewItemModal } from "@/components/admin/catalog/item-modal";
import { EditItemModal } from "@/components/admin/catalog/edit-item-modal";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { toast } from "sonner";
import { ActionBar } from "@/components/admin/catalog/action-bar";
import { useCatalogGroup } from "@/hooks/useCatalogGroup";
import { useCatalogReorder } from "@/hooks/useCatalogReorder";
import { ItemCard } from "@/components/admin/catalog/item-card";
import { SortableItemCard } from "@/components/admin/catalog/sortable-item-card";
import { ArrowLeft, Edit2, GripVertical, LayoutGrid, LayoutList, Loader2, Package, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BusySwitch } from "@/components/admin/catalog/busy-switch";
import { DeleteConfirmation } from "@/components/ui/delete-confirmation";
import { ComplementManagement } from "@/components/admin/catalog/complement-management";
import { IngredientManagement } from "@/components/admin/catalog/ingredient-management";
import { CategoryModal } from "@/components/admin/catalog/category-modal";
import { PricePanel } from "@/components/admin/catalog/price-panel";
import { CategoryManager } from "@/components/admin/catalog/category-manager";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  rectSortingStrategy,
  arrayMove,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  CatalogFiltersState,
  StatusFilter,
  ItemTypeFilter,
  TagKey,
  DEFAULT_FILTERS,
} from "@/types/catalog-filters";


// =============================================================================
// FUNÇÕES AUXILIARES
// =============================================================================

const getPriorityColor = (priority?: number) => {
  if (!priority) return "text-muted-foreground";
  if (priority <= 3) return "text-red-500";
  if (priority <= 6) return "text-amber-500";
  return "text-emerald-500";
};

// =============================================================================
// SORTABLE GROUP WRAPPER
// =============================================================================

function SortableGroupWrapper({ id, disabled, children }: { id: string; disabled: boolean; children: (props: { dragHandleProps: Record<string, any> }) => React.ReactNode }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({ dragHandleProps: { ...attributes, ...listeners } })}
    </div>
  );
}

// =============================================================================
// COMPONENTE PRINCIPAL
// =============================================================================

function CatalogPage() {
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] = useState(false);
  const [groupIdToDelete, setGroupIdToDelete] = useState<string | null>(null);
  const [tab, setTab] = useState<"catalog" | "prices" | "complements" | "ingredients">("catalog");
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<CatalogFiltersState>(DEFAULT_FILTERS);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [newItemInitial, setNewItemInitial] = useState<{ barcode?: string; scaleCode?: string; itemType?: "weight_per_kg" } | undefined>();

  const [adminLayout, setAdminLayout] = useState<'grid' | 'list'>('grid');

  // Celular: lista compacta (o toggle grade/lista só aparece a partir de sm)
  useEffect(() => {
    if (window.matchMedia('(max-width: 639px)').matches) setAdminLayout('list');
    if (new URLSearchParams(window.location.search).get('tab') === 'prices') setTab('prices');
  }, []);

  const { isLoading, catalog, deleteCatalogGroup, isDeletingGroup, toggleCatalogGroupActive, toggleCatalogItemActive, togglingGroupId } = useCatalogGroup();
  const { reorderGroups, reorderItems, isReorderingGroups, isReorderingItems } = useCatalogReorder();

  const groups = catalog?.data || [];
  const hasActiveFilters = filters.status !== "all" || filters.tags.length > 0 || filters.itemType !== "all" || filters.discountOnly || filters.freeDeliveryOnly || filters.outOfStockIngredientOnly;
  const isSearching = searchQuery.trim().length > 0;
  const isFiltering = isSearching || hasActiveFilters;

  const handleStatusChange = useCallback((value: StatusFilter) => setFilters((f) => ({ ...f, status: value })), []);
  const handleTagsChange = useCallback((tags: TagKey[]) => setFilters((f) => ({ ...f, tags })), []);
  const handleItemTypeChange = useCallback((value: ItemTypeFilter) => setFilters((f) => ({ ...f, itemType: value })), []);
  const handleDiscountOnlyChange = useCallback((value: boolean) => setFilters((f) => ({ ...f, discountOnly: value })), []);
  const handleFreeDeliveryOnlyChange = useCallback((value: boolean) => setFilters((f) => ({ ...f, freeDeliveryOnly: value })), []);
  const handleOutOfStockIngredientOnlyChange = useCallback((value: boolean) => setFilters((f) => ({ ...f, outOfStockIngredientOnly: value })), []);
  const handleClearFilters = useCallback(() => setFilters(DEFAULT_FILTERS), []);

  // Leitor de código de barras: acha o item (código de fábrica ou PLU da etiqueta de balança) e abre a edição;
  // sem cadastro, abre o novo item com o código já preenchido.
  const scanner = useBarcodeScanner({
    items: [],
    mode: "weight",
    clearSearch: () => setSearchQuery(""),
    ready: !isLoading,
    onNotReady: () => toast.error("Catálogo carregando. Bipe de novo em instantes."),
    shortcut: true,
    onResult: (_result, code) => {
      const nodes = groups.flatMap((group: any) => {
        const raw = group.attributes?.items;
        return (Array.isArray(raw) ? raw : raw?.data || []).map((entry: any) => entry?.data ?? entry);
      });
      const isScaleLabel = /^2\d{12}$/.test(code);
      const plu = isScaleLabel ? Number(code.slice(1, 7)) : null;
      const found =
        nodes.find((node: any) => node.attributes?.barcode === code) ??
        (plu !== null ? nodes.find((node: any) => node.attributes?.item_type !== "unit" && node.attributes?.scale_code === plu) : undefined);

      if (found) {
        setSearchQuery(found.attributes.name);
        setEditingItemId(String(found.id));
        return;
      }
      setNewItemInitial(isScaleLabel ? { scaleCode: String(plu), itemType: "weight_per_kg" } : { barcode: code });
      setIsItemModalOpen(true);
      toast.info(`Código ${code} não cadastrado. Preencha o cadastro do item.`);
    },
  });

  // O Radix devolve o foco ao botão que abriu o modal; depois disso o campo do leitor volta a ser o foco.
  const refocusScanner = () => setTimeout(scanner.focusInput, 200);

  const validGroups = useMemo(() =>
    [...groups]
      .filter((group: any) => group && group.attributes && group.attributes.name)
      .sort((a: any, b: any) => (a.attributes.priority || 0) - (b.attributes.priority || 0)),
    [groups]
  );

  const groupIds = useMemo(() => validGroups.map((g: any) => g.id), [validGroups]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const handleCreateGroup = () => {
    setEditingGroup(null);
    setIsGroupModalOpen(true);
  };

  const handleEditGroup = (groupId: string) => {
    setEditingGroup(groupId);
    setIsGroupModalOpen(true);
  };

  const handleDeleteGroup = async () => {
    if (groupIdToDelete) {
      await deleteCatalogGroup(groupIdToDelete);
      setIsDeleteConfirmationOpen(false);
    }
    setGroupIdToDelete(null);
  };

  const handleCloseGroupModal = () => {
    setIsGroupModalOpen(false);
    setEditingGroup(null);
  };

  const handleEditCategory = (category: any) => {
    setEditingCategory(category);
    setIsCategoryModalOpen(true);
  };

  const handleGroupDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = groupIds.indexOf(active.id as string);
    const newIndex = groupIds.indexOf(over.id as string);
    const newOrder = arrayMove(groupIds, oldIndex, newIndex);
    reorderGroups(newOrder);
  };

  const handleItemDragEnd = (groupId: string, allItems: any[]) => (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const itemIds = allItems.map((raw: any) => {
      const node = raw?.data ? raw.data : raw;
      return node.id?.toString();
    });

    const oldIndex = itemIds.indexOf(active.id as string);
    const newIndex = itemIds.indexOf(over.id as string);
    const newOrder = arrayMove(itemIds, oldIndex, newIndex);
    reorderItems({ groupId, orderedIds: newOrder });
  };

  // =============================================================================
  // RENDER HELPERS
  // =============================================================================

  const getItemId = (raw: any): string => {
    const node = raw?.data ? raw.data : raw;
    return node.id?.toString();
  };

  const buildItemProps = (node: any, groupId: string) => ({
    id: parseInt(node.id),
    catalog_group_id: parseInt(groupId),
    name: node.attributes.name,
    active: node.attributes.active,
    description: node.attributes.description,
    item_type: node.attributes.item_type as "unit" | "weight_per_kg" | "weight_per_g",
    price: node.attributes.price,
    price_with_discount: node.attributes.price_with_discount as number,
    starting_price: node.attributes.starting_price as number,
    measure_interval: node.attributes.measure_interval as number,
    min_weight: node.attributes.min_weight as number,
    max_weight: node.attributes.max_weight as number,
    image: node.attributes.image_url as string,
    new_tag: !!(node.attributes as any).new_tag,
    best_seller_tag: !!(node.attributes as any).best_seller_tag,
    highlight: !!(node.attributes as any).highlight,
    promotion_tag: !!(node.attributes as any).promotion_tag,
    available_catalog: (node.attributes as any).available_catalog,
    available_pdv: (node.attributes as any).available_pdv,
    free_delivery_enabled: !!(node.attributes as any).free_delivery_enabled,
    has_out_of_stock_ingredient: !!(node.attributes as any).has_out_of_stock_ingredient,
    catalog_item_extras_attributes: node.attributes.extra?.data as unknown as any[],
    catalog_item_prepare_methods_attributes: node.attributes.prepare_method?.data as unknown as any[],
    catalog_item_steps_attributes: node.attributes.steps?.data as unknown as any[],
  });

  const filterItem = (node: any): boolean => {
    const attrs = node.attributes || {};
    const query = searchQuery.trim().toLowerCase();

    if (query && !attrs.name?.toLowerCase().includes(query)) return false;
    if (filters.status === "active" && !attrs.active) return false;
    if (filters.status === "inactive" && attrs.active) return false;
    if (filters.tags.length > 0) {
      const hasTag = filters.tags.some((tag) => !!(attrs as any)[tag]);
      if (!hasTag) return false;
    }
    if (filters.itemType !== "all" && attrs.item_type !== filters.itemType) return false;
    if (filters.discountOnly && !attrs.price_with_discount) return false;
    if (filters.freeDeliveryOnly && !(attrs as any).free_delivery_enabled) return false;
    if (filters.outOfStockIngredientOnly && !(attrs as any).has_out_of_stock_ingredient) return false;

    return true;
  };

  const renderItems = (group: any) => {
    const rawItems: any = (group.attributes as any).items;
    const allItems: any[] = Array.isArray(rawItems)
      ? rawItems
      : rawItems?.data || [];

    const items = isFiltering
      ? allItems.filter((raw: any) => {
          const node = raw?.data ? raw.data : raw;
          return filterItem(node);
        })
      : allItems;

    if (items.length === 0) return null;

    const gridClass = adminLayout === 'list'
      ? "flex flex-col gap-1.5"
      : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3";

    // Se filtro ou busca ativa, renderiza sem drag
    if (isFiltering) {
      return (
        <div className={gridClass}>
          {items.map((raw: any) => {
            const node = raw?.data ? raw.data : raw;
            return (
              <ItemCard key={node.id} item={buildItemProps(node, group.id)} layout={adminLayout} />
            );
          })}
        </div>
      );
    }

    const itemIds = allItems.map(getItemId);

    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleItemDragEnd(group.id, allItems)}
      >
        <SortableContext items={itemIds} strategy={adminLayout === 'list' ? verticalListSortingStrategy : rectSortingStrategy}>
          <div className={gridClass}>
            {allItems.map((raw: any) => {
              const node = raw?.data ? raw.data : raw;
              const id = node.id?.toString();
              return (
                <SortableItemCard
                  key={id}
                  id={id}
                  item={buildItemProps(node, group.id)}
                  layout={adminLayout}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
    );
  };

  // =============================================================================
  // RENDER
  // =============================================================================

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-[#FAF9F7]">
        {(isReorderingGroups || isReorderingItems) && (
          <div role="status" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">
            <Loader2 className="h-4 w-4 animate-spin" />Salvando ordem…
          </div>
        )}
        <div className="bg-white border-b border-[#E5E2DD]">
          <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
            <div className="flex items-center justify-between h-16">
              <div className="flex min-w-0 items-center gap-2 sm:gap-4">
                <a href="/admin" className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors">
                  <ArrowLeft className="w-5 h-5" />
                  <span className="text-sm font-medium hidden sm:block">Voltar</span>
                </a>
                <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
                <h1 className="hidden sm:block font-tomato text-lg font-bold text-gray-900">Catálogo</h1>
              </div>
              <div className="flex min-w-0 items-center gap-3">
                {tab === "catalog" && (
                  <div className="hidden sm:flex items-center bg-[#F0EFEB] p-0.5 rounded-md border border-[#E5E2DD]">
                    <button
                      onClick={() => setAdminLayout('grid')}
                      className={`p-1.5 rounded transition-colors cursor-pointer ${adminLayout === 'grid' ? 'bg-white text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                      title="Visualização em grade"
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setAdminLayout('list')}
                      className={`p-1.5 rounded transition-colors cursor-pointer ${adminLayout === 'list' ? 'bg-white text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                      title="Visualização em lista"
                    >
                      <LayoutList className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-1 bg-[#F0EFEB] p-1 rounded-md overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  onClick={() => setTab("catalog")}
                  className={`px-2.5 sm:px-4 py-1.5 text-[13px] sm:text-sm font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                    tab === "catalog"
                      ? "bg-white text-primary border border-[#E5E2DD]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Catálogo
                </button>
                <button
                  onClick={() => setTab("prices")}
                  className={`px-2.5 sm:px-4 py-1.5 text-[13px] sm:text-sm font-semibold rounded-md text-white transition-all cursor-pointer whitespace-nowrap ${
                    tab === "prices"
                      ? "bg-green-800 ring-2 ring-primary/40 shadow-inner"
                      : "bg-primary hover:bg-primary/90"
                  }`}
                >
                  Ajuste R$
                </button>
                <button
                  onClick={() => setTab("complements")}
                  className={`px-2.5 sm:px-4 py-1.5 text-[13px] sm:text-sm font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                    tab === "complements"
                      ? "bg-white text-primary border border-[#E5E2DD]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Adicionais
                </button>
                <button
                  onClick={() => setTab("ingredients")}
                  className={`px-2.5 sm:px-4 py-1.5 text-[13px] sm:text-sm font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                    tab === "ingredients"
                      ? "bg-white text-primary border border-[#E5E2DD]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Ingredientes
                </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6">

          {tab === "prices" ? (
            <PricePanel />
          ) : tab === "catalog" ? (
            <>
              <ActionBar
                onNewCategory={() => { setEditingCategory(null); setIsCategoryModalOpen(true); }}
                onNewGroup={handleCreateGroup}
                onNewItem={() => { setNewItemInitial(undefined); setIsItemModalOpen(true); }}
                scanner={scanner}
                hasGroups={validGroups.length > 0}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                filters={filters}
                onStatusChange={handleStatusChange}
                onTagsChange={handleTagsChange}
                onItemTypeChange={handleItemTypeChange}
                onDiscountOnlyChange={handleDiscountOnlyChange}
                onFreeDeliveryOnlyChange={handleFreeDeliveryOnlyChange}
                onOutOfStockIngredientOnlyChange={handleOutOfStockIngredientOnlyChange}
                onClearFilters={handleClearFilters}
              />

              <CategoryManager onEdit={handleEditCategory} />

              <CategoryModal open={isCategoryModalOpen} onOpenChange={(open) => { setIsCategoryModalOpen(open); if (!open) setEditingCategory(null); }} category={editingCategory} />

              <GroupModal
                isOpen={isGroupModalOpen}
                onOpenChange={(open) => {
                  if (!open) handleCloseGroupModal();
                }}
                editingGroup={editingGroup}
              />
              <NewItemModal
                isOpen={isItemModalOpen}
                onOpenChange={(open) => {
                  setIsItemModalOpen(open);
                  if (open) return;
                  if (newItemInitial) setSearchQuery(""); // abriu por bipagem: a busca não deve ficar presa
                  refocusScanner();
                }}
                initial={newItemInitial}
              />
              {editingItemId && (
                <EditItemModal
                  id={editingItemId}
                  isOpen
                  onOpenChange={(open) => { if (!open) { setEditingItemId(null); setSearchQuery(""); refocusScanner(); } }}
                />
              )}

              {/* Loading */}
              {isLoading ? (
                <div className="flex flex-col items-center justify-center w-full py-12 gap-3">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <p className="text-sm text-muted-foreground">Carregando catálogo...</p>
                </div>
              ) : validGroups.length === 0 ? (
                /* Empty State */
                <div className="flex flex-col items-center justify-center py-16 gap-4">
                  <Package className="h-10 w-10 text-muted-foreground" />
                  <h3 className="font-tomato text-base font-semibold text-foreground">Nenhum grupo encontrado</h3>
                  <p className="text-sm text-muted-foreground text-center max-w-xs leading-relaxed">
                    Crie seu primeiro grupo para começar a organizar seus produtos
                  </p>
                  <Button onClick={handleCreateGroup} className="gap-2 border border-gray-300 cursor-pointer">
                    <Plus className="h-4 w-4" />
                    Criar Primeiro Grupo
                  </Button>
                </div>
              ) : (
                /* Lista de Grupos */
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleGroupDragEnd}
                >
                  <SortableContext items={groupIds} strategy={verticalListSortingStrategy}>
                    <div className="flex flex-col gap-4 w-full pb-8">
                      {validGroups.map((group: any) => {
                        const itemsContent = renderItems(group);
                        if (isFiltering && itemsContent === null) return null;

                        return (
                          <SortableGroupWrapper key={group.id} id={group.id} disabled={isFiltering}>
                            {({ dragHandleProps }) => (
                              <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
                                {/* Header do grupo */}
                                <div className="flex flex-wrap items-center justify-between gap-y-2 px-4 py-3 border-b border-[#E5E2DD]">
                                  <div className="flex items-center w-full sm:w-auto sm:flex-1 min-w-0 sm:mr-3 gap-2">
                                    {!isFiltering && (
                                      <div
                                        className="-ml-2 flex h-11 w-11 sm:h-8 sm:w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:text-foreground active:cursor-grabbing active:bg-[#F0EFEB] transition-colors"
                                        {...dragHandleProps}
                                      >
                                        <GripVertical className="h-6 w-6 sm:h-4 sm:w-4" />
                                      </div>
                                    )}
                                    <div className="flex-1 min-w-0">
                                      <h2 className="font-tomato text-base font-semibold text-foreground truncate">
                                        {group.attributes.name}
                                      </h2>
                                      {group.attributes.description && (
                                        <p className="text-sm text-muted-foreground line-clamp-1 mt-0.5">
                                          {group.attributes.description}
                                        </p>
                                      )}
                                      {group.attributes.priority && (
                                        <p className={`text-[11px] font-medium mt-1 ${getPriorityColor(group.attributes.priority)}`}>
                                          Prioridade: {group.attributes.priority}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex w-full sm:w-auto items-center justify-end gap-2">
                                    {/* Container Status/Editar do Grupo */}
                                    <div className="bg-white rounded-md py-1 px-3 flex items-center border border-[#E5E2DD] gap-3">
                                      <div className="flex items-center gap-2">
                                        <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-tight">
                                          {group.attributes.active ? "Ativo" : "Pausado"}
                                        </span>
                                        <BusySwitch
                                          pending={togglingGroupId === group.id}
                                          busyClassName="h-8 w-12 scale-90 sm:scale-[0.6]"
                                          checked={group.attributes.active}
                                          onCheckedChange={(checked) => {
                                            toggleCatalogGroupActive({ id: group.id, active: checked });
                                          }}
                                          className="scale-90 sm:scale-[0.6] origin-center"
                                        />
                                      </div>

                                      <div className="w-[1px] h-3 bg-[#E5E2DD]" />

                                      <button
                                        className="cursor-pointer flex min-h-11 sm:min-h-0 items-center gap-1.5 text-xs sm:text-[10px] font-bold text-muted-foreground hover:text-primary transition-colors uppercase tracking-tight"
                                        onClick={() => handleEditGroup(group.id)}
                                      >
                                        <Edit2 className="h-4 w-4 sm:h-3 sm:w-3" />
                                        Editar
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                {/* Items do grupo */}
                                <div className="p-3">
                                  {itemsContent || (
                                    <div className="text-center py-6">
                                      <p className="text-sm text-muted-foreground">Este grupo não possui itens</p>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </SortableGroupWrapper>
                        );
                      })}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </>
          ) : tab === "complements" ? (
            <ComplementManagement />
          ) : (
            <IngredientManagement />
          )}
        </div>

      </div>

      <DeleteConfirmation
        isOpen={isDeleteConfirmationOpen}
        onOpenChange={setIsDeleteConfirmationOpen}
        onConfirm={handleDeleteGroup}
        isLoading={isDeletingGroup}
        type="grupo"
      />
    </ProtectedRoute>
  );
}

export default CatalogPage;
