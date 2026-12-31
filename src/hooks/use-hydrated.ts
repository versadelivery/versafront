import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

// false no servidor e enquanto o React casa o HTML do servidor com a página do navegador; true depois.
// Serve para o que vem do localStorage: no recarregar, o provedor lê antes de a página terminar de montar.
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false)
}
