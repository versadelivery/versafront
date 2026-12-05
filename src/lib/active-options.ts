// Opção de montagem inativa (sem estoque) continua no admin, mas não é oferecida ao cliente nem no PDV.
export function activeSteps<T extends { attributes?: any }>(steps: T[] | undefined): T[] {
  return (steps ?? []).map((step) => {
    const options = step.attributes?.options?.data
    if (!Array.isArray(options)) return step
    return { ...step, attributes: { ...step.attributes, options: { ...step.attributes.options, data: options.filter((o: any) => o?.attributes?.active !== false) } } }
  })
}
