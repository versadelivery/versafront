"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Loader2,
  LocateFixed,
  MapPin,
  Route,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { AddressNumberField } from "@/components/address-number-field";
import { AddressSearchInput } from "@/components/map/address-search-input";
import { LocationPickerMap } from "@/components/map/location-picker-map";
import {
  DeliveryQuote,
  GeoPlace,
  formatDistance,
  getDeliveryQuote,
  parseDeliveryQuoteError,
  reverseGeocode,
} from "@/services/geocoding-service";
import { formatPrice } from "@/utils/format-price";

type Step = "address" | "confirm" | "done";

export interface KmDeliveryState {
  /** "done" = o cliente confirmou o pin; só assim o endereço vale para o pedido */
  step: Step;
  address: string;
  number: string;
  neighborhood: string;
  complement: string;
  reference: string;
  latitude: number | null;
  longitude: number | null;
  quote: DeliveryQuote | null;
  error: string | null;
  isCalculating: boolean;
}

export const emptyKmDeliveryState: KmDeliveryState = {
  step: "address",
  address: "",
  number: "",
  neighborhood: "",
  complement: "",
  reference: "",
  latitude: null,
  longitude: null,
  quote: null,
  error: null,
  isCalculating: false,
};

const QUOTE_DEBOUNCE_MS = 350;
const REVERSE_DEBOUNCE_MS = 700;
// O tempo do navegador não conta a espera pela permissão, e alguns nunca respondem.
const GPS_WATCHDOG_MS = 20000;
const GPS_FAILED = "Não conseguimos pegar sua localização. Digite o endereço ou marque no mapa.";
const REVERSE_FAILED = "Não achamos o endereço deste ponto. Confira ou escreva a rua.";

interface KmDeliveryAddressProps {
  shopId: string | number;
  storeLatitude: number | null;
  storeLongitude: number | null;
  itemsTotal: number;
  catalogItemIds?: Array<string | number>;
  value: KmDeliveryState;
  onChange: (updater: (previous: KmDeliveryState) => KmDeliveryState) => void;
  fieldErrors: Record<string, string>;
  /** Pergunta "Você está no local de entrega?": só para o cliente, no PDV quem usa é a loja */
  askLocation?: boolean;
}

const STEP_LABELS: { key: Step; label: string }[] = [
  { key: "address", label: "Endereço" },
  { key: "confirm", label: "Localização" },
  { key: "done", label: "Entrega" },
];

export function KmDeliveryAddress({
  shopId,
  storeLatitude,
  storeLongitude,
  itemsTotal,
  catalogItemIds,
  value,
  onChange,
  fieldErrors,
  askLocation = false,
}: KmDeliveryAddressProps) {
  const { step, latitude: pinLatitude, longitude: pinLongitude } = value;
  const [isResolvingPin, setIsResolvingPin] = useState(false);
  const [reverseFailed, setReverseFailed] = useState(false);
  const [isMapMoving, setIsMapMoving] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const reverseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Senhas dos pedidos em andamento: uma ação mais nova do cliente invalida a resposta atrasada.
  const reverseRequestRef = useRef(0);
  const gpsRequestRef = useRef(0);

  const hasCoordinates = pinLatitude !== null && pinLongitude !== null;
  const mapLatitude = pinLatitude ?? storeLatitude ?? 0;
  const mapLongitude = pinLongitude ?? storeLongitude ?? 0;
  const roundedTotal = Math.round(itemsTotal * 100) / 100;

  useEffect(() => () => {
    gpsRequestRef.current += 1;
  }, []);

  const normalizedCatalogIdsKey = (catalogItemIds ?? [])
    .map(String)
    .filter(Boolean)
    .sort()
    .filter((id, index, arr) => index === 0 || id !== arr[index - 1])
    .join(",");

  // Calcula a taxa sempre que o pin, o total ou os itens mudam. A limpeza descarta a resposta
  // da consulta anterior: vale só a do último ponto, mesmo que a antiga chegue depois.
  const isQuoting = step !== "address";
  useEffect(() => {
    if (!isQuoting || pinLatitude === null || pinLongitude === null) return;

    let active = true;
    onChange(previous => ({ ...previous, isCalculating: true, error: null }));

    const timer = setTimeout(async () => {
      try {
        const quote = await getDeliveryQuote({
          shopId,
          latitude: pinLatitude,
          longitude: pinLongitude,
          itemsTotal: roundedTotal,
          catalogItemIds: normalizedCatalogIdsKey ? normalizedCatalogIdsKey.split(",") : undefined,
        });
        if (active) onChange(previous => ({ ...previous, quote, error: null, isCalculating: false }));
      } catch (error) {
        if (!active) return;
        const parsed = parseDeliveryQuoteError(error);
        onChange(previous => ({ ...previous, quote: null, error: parsed.message, isCalculating: false }));
      }
    }, QUOTE_DEBOUNCE_MS);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isQuoting, pinLatitude, pinLongitude, roundedTotal, normalizedCatalogIdsKey, quoteAttempt, shopId, onChange]);

  const cancelLocating = () => {
    gpsRequestRef.current += 1;
    setIsLocating(false);
  };

  const cancelReverse = () => {
    reverseRequestRef.current += 1;
    if (reverseTimerRef.current) clearTimeout(reverseTimerRef.current);
    setIsResolvingPin(false);
    setReverseFailed(false);
  };

  // Endereço aproximado do ponto. Só escreve se o pin ainda for o mesmo e o cliente não digitou depois.
  const resolveAddress = (latitude: number, longitude: number, delay: number) => {
    cancelReverse();
    const request = reverseRequestRef.current;
    setIsResolvingPin(true);

    reverseTimerRef.current = setTimeout(async () => {
      const place = await reverseGeocode(shopId, latitude, longitude).catch(() => null);
      if (request !== reverseRequestRef.current) return;
      setIsResolvingPin(false);
      if (!place?.label) {
        setReverseFailed(true);
        return;
      }
      onChange(previous =>
        previous.latitude === latitude && previous.longitude === longitude
          ? { ...previous, address: place.label }
          : previous
      );
    }, delay);
  };

  // Vai para o mapa em um lugar novo. Número e complemento do endereço anterior não valem aqui.
  const goToPlace = (address: string, latitude: number, longitude: number) => {
    onChange(previous => {
      const isOtherPlace =
        previous.latitude !== null && (previous.latitude !== latitude || previous.longitude !== longitude);
      return {
        ...previous,
        ...(isOtherPlace && { number: "", neighborhood: "", complement: "", reference: "" }),
        step: "confirm",
        address,
        latitude,
        longitude,
        quote: null,
        error: null,
        isCalculating: true,
      };
    });
  };

  const handleSearchInput = (address: string) => {
    cancelLocating();
    cancelReverse();
    setLocationNotice("");
    // Escrever outra rua larga o ponto anterior: texto e pin são sempre do mesmo lugar.
    onChange(previous =>
      previous.latitude === null
        ? { ...previous, address }
        : { ...emptyKmDeliveryState, address }
    );
  };

  const handleSelectSuggestion = (place: GeoPlace) => {
    cancelLocating();
    cancelReverse();
    goToPlace(place.label, place.latitude, place.longitude);
  };

  const handlePinChange = (latitude: number, longitude: number) => {
    cancelLocating();
    onChange(previous => ({ ...previous, latitude, longitude, quote: null, error: null, isCalculating: true }));
    resolveAddress(latitude, longitude, REVERSE_DEBOUNCE_MS);
  };

  const locateMe = () => {
    cancelLocating();
    setLocationNotice("");
    if (!navigator.geolocation) {
      setLocationNotice(GPS_FAILED);
      return;
    }

    const request = gpsRequestRef.current;
    setIsLocating(true);

    const fail = () => {
      if (request !== gpsRequestRef.current) return;
      cancelLocating();
      setLocationNotice(GPS_FAILED);
    };
    const watchdog = setTimeout(fail, GPS_WATCHDOG_MS);

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        clearTimeout(watchdog);
        if (request !== gpsRequestRef.current) return;
        cancelLocating();
        goToPlace("", coords.latitude, coords.longitude);
        resolveAddress(coords.latitude, coords.longitude, 0);
      },
      () => {
        clearTimeout(watchdog);
        fail();
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const typeAddress = () => {
    cancelLocating();
    setLocationNotice("");
    document.getElementById("kmAddress")?.focus();
  };

  const startFromMap = () => {
    cancelLocating();
    setLocationNotice("");
    onChange(previous => ({ ...previous, step: "confirm" }));
  };

  const backToAddress = () => {
    onChange(previous => ({ ...previous, step: "address", quote: null, error: null, isCalculating: false }));
  };

  const adjustPin = () => onChange(previous => ({ ...previous, step: "confirm" }));

  const canConfirm = hasCoordinates && !!value.quote && !value.isCalculating && !value.error && !isMapMoving;

  const confirmLocation = () => {
    if (canConfirm) onChange(previous => ({ ...previous, step: "done" }));
  };

  const freeMinimum = value.quote?.free_delivery_minimum ?? 0;
  const missingForFree = freeMinimum - roundedTotal;

  // Mesma caixa na confirmação do pin e no resumo: a taxa aparece antes de o cliente confirmar.
  const feeSummary = (
    <>
      {value.isCalculating && (
        <div className="flex items-center gap-2 rounded-md border border-[#E5E2DD] px-4 py-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Calculando a taxa de entrega...
        </div>
      )}

      {!value.isCalculating && value.error && (
        <div className="flex items-start gap-2.5 rounded-md border border-amber-400 px-4 py-3" role="alert" data-testid="km-quote-error">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-500" />
          <div className="space-y-1">
            <p className="text-sm text-amber-700">{value.error}</p>
            <div className="flex flex-wrap gap-x-4">
              {step === "done" && (
                <button
                  type="button"
                  onClick={adjustPin}
                  className="cursor-pointer py-1 text-sm font-medium text-amber-800 underline"
                >
                  Revisar localização
                </button>
              )}
              <button
                type="button"
                onClick={() => setQuoteAttempt(attempt => attempt + 1)}
                className="cursor-pointer py-1 text-sm font-medium text-amber-800 underline"
              >
                Tentar de novo
              </button>
            </div>
          </div>
        </div>
      )}

      {!value.isCalculating && value.quote && (
        <div className="rounded-md border border-[#E5E2DD] px-4 py-3" data-testid="km-quote">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm text-gray-700">
              <Route className="h-4 w-4 flex-shrink-0 text-primary" />
              {formatDistance(value.quote.distance_km)} de distância{value.quote.estimated ? " (aproximada)" : ""}
            </span>
            <span className="flex-shrink-0 text-base font-semibold text-primary">
              {value.quote.amount === 0 ? "Grátis" : formatPrice(value.quote.amount)}
            </span>
          </div>
          {value.quote.duration_minutes !== null && (
            <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              <Truck className="h-3.5 w-3.5" />
              Cerca de {value.quote.duration_minutes} min de trajeto
            </p>
          )}
          {value.quote.amount === 0 && value.quote.free_delivery_reason === "item" && (
            <p className="mt-1.5 text-xs font-medium text-[#009246]">
              Frete grátis garantido pelo item{value.quote.free_delivery_item_name ? ` ${value.quote.free_delivery_item_name}` : ""}!
            </p>
          )}
          {value.quote.amount > 0 && freeMinimum > 0 && missingForFree > 0 && (
            <p className="mt-1.5 text-xs text-gray-500" data-testid="km-free-remaining">
              Frete grátis neste endereço a partir de {formatPrice(freeMinimum)}, faltam {formatPrice(missingForFree)}
            </p>
          )}
        </div>
      )}
    </>
  );

  const currentStepIndex = STEP_LABELS.findIndex(item => item.key === step);

  return (
    <div className="space-y-4">
      <ol className="flex items-center gap-2">
        {STEP_LABELS.map((item, index) => {
          const isDone = index < currentStepIndex;
          const isCurrent = index === currentStepIndex;
          return (
            <li key={item.key} className="flex flex-1 items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  isDone && "bg-primary text-white",
                  isCurrent && "border-2 border-primary text-primary",
                  !isDone && !isCurrent && "bg-gray-100 text-gray-400"
                )}
              >
                {isDone ? <Check className="h-3 w-3" /> : index + 1}
              </span>
              <span
                className={cn(
                  "hidden text-sm sm:block",
                  isCurrent ? "font-medium text-gray-900" : "text-muted-foreground"
                )}
              >
                {item.label}
              </span>
              {index < STEP_LABELS.length - 1 && <span className="h-px flex-1 bg-[#E5E2DD]" />}
            </li>
          );
        })}
      </ol>

      {step === "address" && (
        <div className="space-y-3">
          {askLocation && (
            <div className="space-y-2.5 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-4 py-3" data-testid="km-ask-location">
              <p className="text-sm font-medium text-gray-900">Você está no local de entrega?</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  onClick={locateMe}
                  disabled={isLocating}
                  className="h-11 cursor-pointer gap-2 sm:flex-1"
                >
                  {isLocating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                  {isLocating ? "Buscando sua localização..." : "Sim, usar minha localização"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={typeAddress}
                  className="h-11 cursor-pointer border-[#E5E2DD] sm:flex-1"
                >
                  Não, vou digitar
                </Button>
              </div>
              {locationNotice && (
                <p className="text-sm text-amber-700" role="alert" data-testid="km-location-notice">{locationNotice}</p>
              )}
            </div>
          )}

          <div>
            <Label htmlFor="kmAddress" className="mb-1.5 block text-sm font-medium text-gray-700">
              Endereço de entrega <span className="text-red-500">*</span>
            </Label>
            <p className="mb-1.5 text-sm text-muted-foreground">
              Digite a rua, o bairro e a cidade e escolha o endereço na lista.
            </p>
            <AddressSearchInput
              id="kmAddress"
              shopId={shopId}
              value={value.address}
              onValueChange={handleSearchInput}
              onSelect={handleSelectSuggestion}
              placeholder="Ex: Rua das Flores, Centro, Fortaleza"
              hasError={!!fieldErrors.address}
            />
            {fieldErrors.address && <p className="mt-1 text-sm text-red-500">{fieldErrors.address}</p>}
          </div>

          <button
            type="button"
            onClick={startFromMap}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 text-left text-sm font-medium text-primary hover:underline"
          >
            <MapPin className="h-3.5 w-3.5" />
            Não encontrei meu endereço, marcar no mapa
          </button>
        </div>
      )}

      {step === "confirm" && (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-4 py-3">
            <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
            <p className="text-sm text-gray-700">
              Mova o mapa até o pin ficar na porta da sua casa. É essa posição que define a taxa de entrega.
            </p>
          </div>

          <LocationPickerMap
            latitude={mapLatitude}
            longitude={mapLongitude}
            onChange={handlePinChange}
            onMovingChange={setIsMapMoving}
            className="h-[260px] w-full sm:h-[320px]"
          />

          {hasCoordinates ? (
            <div data-testid="km-found-address">
              <p className="text-xs font-medium text-muted-foreground">Endereço aproximado</p>
              <p className="text-sm text-gray-900">
                {isResolvingPin ? "Atualizando endereço..." : value.address || "Você escreve a rua no próximo passo"}
              </p>
              {reverseFailed && <p className="mt-1 text-sm text-amber-700">{REVERSE_FAILED}</p>}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Mova o mapa para marcar a localização</p>
          )}

          {feeSummary}
          {fieldErrors.address && !value.error && <p className="text-sm text-red-500">{fieldErrors.address}</p>}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={backToAddress}
              className="h-11 cursor-pointer gap-1.5 rounded-md border-[#E5E2DD]"
            >
              <ChevronLeft className="h-4 w-4" />
              Voltar
            </Button>
            <Button
              type="button"
              onClick={confirmLocation}
              disabled={!canConfirm}
              className="h-11 flex-1 cursor-pointer rounded-md text-base font-semibold"
            >
              Confirmar localização
            </Button>
          </div>
        </div>
      )}

      {step === "done" && (
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <Label htmlFor="kmStreet" className="text-sm font-medium text-gray-700">
                Endereço <span className="text-red-500">*</span>
              </Label>
              <button
                type="button"
                onClick={adjustPin}
                className="flex flex-shrink-0 cursor-pointer items-center gap-1.5 py-1 text-sm font-medium text-primary hover:underline"
              >
                <MapPin className="h-3.5 w-3.5" />
                Ajustar no mapa
              </button>
            </div>
            <Input
              id="kmStreet"
              value={value.address}
              onChange={(event) => {
                const address = event.target.value;
                cancelReverse();
                onChange(previous => ({ ...previous, address }));
              }}
              placeholder={isResolvingPin ? "Atualizando endereço..." : "Nome da rua"}
              className={cn(
                "text-sm border-[#E5E2DD] focus:border-primary/40",
                fieldErrors.address && !value.address.trim() && "border-red-400 focus:border-red-400"
              )}
            />
            {reverseFailed && <p className="mt-1 text-sm text-amber-700">{REVERSE_FAILED}</p>}
            {fieldErrors.address && !value.address.trim() && (
              <p className="mt-1 text-sm text-red-500">{fieldErrors.address}</p>
            )}
          </div>

          {feeSummary}

          {/*
            Número e bairro são sempre digitados pelo cliente, nunca preenchidos
            pelo geocoder. Em cidades pequenas o OpenStreetMap quase não tem número
            de casa mapeado (Itapajé/CE tem 3 no município inteiro) e só dois
            bairros para toda a cidade, qualquer palpite viria errado.
          */}
          <div className="space-y-3">
            <div>
              <Label htmlFor="kmNumber" className="mb-1.5 block text-sm font-medium text-gray-700">
                Número <span className="text-red-500">*</span>
              </Label>
              <AddressNumberField
                id="kmNumber"
                value={value.number}
                onChange={(number) => onChange(previous => ({ ...previous, number }))}
                hasError={!!fieldErrors.number}
                className="text-sm border-[#E5E2DD] focus:border-primary/40"
              />
            </div>
            <div>
              <Label htmlFor="kmNeighborhood" className="mb-1.5 block text-sm font-medium text-gray-700">
                Bairro <span className="text-red-500">*</span>
              </Label>
              <Input
                id="kmNeighborhood"
                value={value.neighborhood}
                onChange={(event) => onChange(previous => ({ ...previous, neighborhood: event.target.value }))}
                placeholder="Bairro"
                className={cn(
                  "text-sm border-[#E5E2DD] focus:border-primary/40",
                  fieldErrors.neighborhood && "border-red-400 focus:border-red-400"
                )}
              />
            </div>
          </div>

          {fieldErrors.number || fieldErrors.neighborhood ? (
            <p className="text-sm text-red-500">{fieldErrors.number || fieldErrors.neighborhood}</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              O mapa não sabe o número nem o bairro. Preencha para o entregador achar você.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="kmComplement" className="mb-1.5 block text-sm font-medium text-gray-700">
                Complemento
              </Label>
              <Input
                id="kmComplement"
                value={value.complement}
                onChange={(event) => onChange(previous => ({ ...previous, complement: event.target.value }))}
                placeholder="Apto, bloco..."
                className="border-[#E5E2DD] text-sm focus:border-primary/40"
              />
            </div>
            <div>
              <Label htmlFor="kmReference" className="mb-1.5 block text-sm font-medium text-gray-700">
                Referência
              </Label>
              <Input
                id="kmReference"
                value={value.reference}
                onChange={(event) => onChange(previous => ({ ...previous, reference: event.target.value }))}
                placeholder="Perto do..."
                className="border-[#E5E2DD] text-sm focus:border-primary/40"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
