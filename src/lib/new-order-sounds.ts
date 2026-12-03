// Sons do alerta de "novo pedido". O lojista escolhe um; a lista e a síntese ficam aqui para o hook
// (que toca em qualquer tela do painel) e o seletor (botão de ouvir) usarem exatamente o mesmo som.

export type NewOrderSoundId = "coins" | "bell" | "doorbell" | "phone"

export const NEW_ORDER_SOUNDS: { id: NewOrderSoundId; label: string }[] = [
  { id: "coins", label: "Moedas" },
  { id: "bell", label: "Sino" },
  { id: "doorbell", label: "Campainha" },
  { id: "phone", label: "Telefone" },
]

export const DEFAULT_NEW_ORDER_SOUND: NewOrderSoundId = "coins"

export const isNewOrderSoundId = (value: unknown): value is NewOrderSoundId =>
  NEW_ORDER_SOUNDS.some((sound) => sound.id === value)

// Valor salvo antigo ou inválido cai no som padrão
export const resolveNewOrderSound = (value: unknown): NewOrderSoundId => (isNewOrderSoundId(value) ? value : DEFAULT_NEW_ORDER_SOUND)

export interface SoundNote {
  at: number // segundos desde o início
  frequency: number
  endFrequency: number
  duration: number
  level: number // 0..1, multiplicado pelo volume
  type: OscillatorType
}

const note = (at: number, frequency: number, duration: number, level: number, type: OscillatorType = "sine", endRatio = 1): SoundNote => ({
  at, frequency, endFrequency: frequency * endRatio, duration, level, type,
})

// Cada som é só uma lista de notas: fácil de ouvir, de testar e de ajustar
export function newOrderNotes(id: NewOrderSoundId): SoundNote[] {
  switch (id) {
    case "bell":
      // Duas batidas de sino: fundamental + parciais inarmônicas, decaimento longo
      return [0, 0.45].flatMap((at) => [
        note(at, 880, 1.1, 0.6),
        note(at, 880 * 2.76, 0.7, 0.25),
        note(at, 880 * 5.4, 0.35, 0.12),
      ])
    case "doorbell":
      // "Ding-dong" duas vezes
      return [0, 0.9].flatMap((at) => [
        note(at, 659, 0.55, 0.6, "triangle"),
        note(at + 0.35, 523, 0.75, 0.6, "triangle"),
      ])
    case "phone":
      return [] // toca um arquivo, ver SOUND_FILES
    case "coins":
    default:
      // Moedas caindo e uma batida grave de cofre no fim
      return [
        ...[
          { at: 0, frequency: 1980, duration: 0.16, level: 0.55 },
          { at: 0.11, frequency: 2440, duration: 0.13, level: 0.48 },
          { at: 0.21, frequency: 1760, duration: 0.18, level: 0.58 },
          { at: 0.34, frequency: 2210, duration: 0.2, level: 0.62 },
        ].flatMap(({ at, frequency, duration, level }) => [
          note(at, frequency, duration, level, "triangle", 0.72),
          note(at, frequency * 1.47, duration, level / 2, "sine", 0.72),
        ]),
        note(0.48, 150, 0.34, 0.72, "sine", 72 / 150),
      ]
  }
}

// Um AudioContext só, reaproveitado: criar um por som deixava o navegador recusar o áudio (limite de contextos)
// e o contexto novo nascia suspenso quando não havia gesto recente.
let sharedContext: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null
  const Ctor = window.AudioContext || (window as any).webkitAudioContext
  if (!Ctor) return null
  if (!sharedContext || sharedContext.state === "closed") sharedContext = new Ctor()
  return sharedContext
}

// Destrava o contexto compartilhado (chamado no primeiro gesto do usuário)
export function unlockAudio() {
  const ctx = audioContext()
  if (ctx?.state === "suspended") void ctx.resume().catch(() => {})
}

// Sons que são arquivo em public/ em vez de síntese
export const SOUND_FILES: Partial<Record<NewOrderSoundId, string>> = { phone: "/sounds/telefone.mp3" }

let fileAudio: HTMLAudioElement | null = null

export function playNewOrderSound(id: NewOrderSoundId, volume: number): boolean {
  const file = SOUND_FILES[id]
  if (file) {
    if (typeof window === "undefined") return false
    fileAudio?.pause()
    fileAudio = new Audio(file)
    fileAudio.volume = Math.min(1, Math.max(0, volume))
    fileAudio.playbackRate = 1.3 // acelera sem mudar o tom (preservesPitch é o padrão)
    void fileAudio.play().catch(() => {})
    return true
  }
  const ctx = audioContext()
  if (!ctx) return false
  if (ctx.state === "suspended") void ctx.resume().catch(() => {})
  const start = ctx.currentTime + 0.02
  newOrderNotes(id).forEach((n) => {
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    const from = start + n.at
    const to = from + n.duration
    oscillator.type = n.type
    oscillator.frequency.setValueAtTime(n.frequency, from)
    if (n.endFrequency !== n.frequency) oscillator.frequency.exponentialRampToValueAtTime(n.endFrequency, to)
    gain.gain.setValueAtTime(Math.max(0.001, volume * n.level), from)
    gain.gain.exponentialRampToValueAtTime(0.001, to)
    oscillator.connect(gain)
    gain.connect(ctx.destination)
    oscillator.start(from)
    oscillator.stop(to)
  })
  return true
}
