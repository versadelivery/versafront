// ahoy.js usa `window` assim que é importado, e a vitrine também é montada no servidor:
// só carrega no navegador, e configura uma vez.
let client: Promise<typeof import("ahoy.js").default> | undefined

export const loadAhoy = () =>
  (client ??= import("ahoy.js").then(({ default: ahoy }) => {
    ahoy.configure({ urlPrefix: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001" })
    return ahoy
  }))
