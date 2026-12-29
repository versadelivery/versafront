// Código secreto do link do pedido: sem ele (e sem login) a API só devolve o andamento.
export const orderPath = (path: string, token?: string | null) => (token ? `${path}?t=${encodeURIComponent(token)}` : path)

export const orderApiUrl = (baseUrl: string, id: string | number, token?: string | null) =>
  token ? `${baseUrl}/orders/${id}?order_token=${encodeURIComponent(token)}` : `${baseUrl}/orders/${id}`

// Só no navegador (dentro de efeitos e eventos)
export const tokenFromLocation = () => new URLSearchParams(window.location.search).get("t")
